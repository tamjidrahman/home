//! Signing in through the person's own browser (RFC 8252).
//!
//! Authentik sends the browser back to an address on this computer, where the
//! app listens for just that one answer.

use std::time::Duration;

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{oneshot, Mutex};
use url::Url;

const PATIENCE: Duration = Duration::from_secs(300);
/// A browser may open a connection and say nothing on it.
const SILENCE: Duration = Duration::from_secs(5);
const LONGEST_REQUEST: usize = 16 * 1024;

/// Ends the sign-in that is under way, if there is one.
#[derive(Default)]
pub struct Pending(Mutex<Option<oneshot::Sender<()>>>);

#[derive(Debug, PartialEq, Serialize)]
pub struct Answer {
    code: String,
    verifier: String,
}

fn random() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| error.to_string())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

/// The code in the browser's request, None if it asked for something else.
fn code_in(request: &str, path: &str, state: &str) -> Option<Result<String, String>> {
    let target = request.strip_prefix("GET ")?.split(' ').next()?;
    let url = Url::parse("http://localhost").ok()?.join(target).ok()?;
    if url.path() != path {
        return None;
    }
    let find = |name: &str| url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value.into_owned());
    // Another page could send the browser here too, but could not know the state.
    if find("state").as_deref() != Some(state) {
        return None;
    }
    Some(match find("code") {
        Some(code) => Ok(code),
        None => Err(find("error_description").unwrap_or_else(|| "Authentik didn't sign you in.".into())),
    })
}

async fn request_from(stream: &mut TcpStream) -> String {
    let mut bytes = Vec::new();
    let mut chunk = [0u8; 2048];
    while bytes.len() < LONGEST_REQUEST && !bytes.windows(4).any(|end| end == b"\r\n\r\n") {
        match stream.read(&mut chunk).await {
            Ok(0) | Err(_) => break,
            Ok(count) => bytes.extend_from_slice(&chunk[..count]),
        }
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

async fn reply(stream: &mut TcpStream, status: &str, words: &str) {
    let page = format!(
        "<!doctype html><meta charset=utf-8><meta name=color-scheme content=\"light dark\"><title>basha</title>\
         <body style=\"font:18px system-ui;display:grid;place-items:center;height:90vh;margin:0\"><p>{words}</p>"
    );
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        page.len()
    );
    let _ = stream.write_all((head + &page).as_bytes()).await;
    let _ = stream.shutdown().await;
}

async fn answer_on(listener: &TcpListener, path: &str, state: &str) -> Result<String, String> {
    loop {
        let (mut stream, _) = listener.accept().await.map_err(|error| error.to_string())?;
        let request = tokio::time::timeout(SILENCE, request_from(&mut stream)).await.unwrap_or_default();
        match code_in(&request, path, state) {
            Some(Ok(code)) => {
                reply(&mut stream, "200 OK", "You're signed in. You can close this tab.").await;
                return Ok(code);
            }
            Some(Err(why)) => {
                reply(&mut stream, "200 OK", "That didn't sign you in. Go back to the app to try again.").await;
                return Err(why);
            }
            None => reply(&mut stream, "404 Not Found", "Nothing here.").await,
        }
    }
}

/// Opens `authorize`, which names its own redirect address, and waits there for the code.
#[tauri::command]
pub async fn sign_in(app: AppHandle, pending: State<'_, Pending>, authorize: String) -> Result<Answer, String> {
    let mut address = Url::parse(&authorize).map_err(|error| error.to_string())?;
    let redirect = address
        .query_pairs()
        .find(|(key, _)| key == "redirect_uri")
        .and_then(|(_, value)| Url::parse(&value).ok())
        .ok_or("The sign-in address names no way back.")?;
    let port = redirect.port().ok_or("The sign-in address names no port.")?;

    let (cancel, cancelled) = oneshot::channel();
    // Replacing the last one ends it, which frees the port.
    drop(pending.0.lock().await.replace(cancel));

    let mut attempts = 0;
    let listener = loop {
        match TcpListener::bind(("127.0.0.1", port)).await {
            Ok(listener) => break listener,
            Err(_) if attempts < 10 => {
                attempts += 1;
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            Err(error) => return Err(format!("Another program is using port {port} ({error}).")),
        }
    };

    let state = random()?;
    let verifier = random()?;
    address
        .query_pairs_mut()
        .append_pair("state", &state)
        .append_pair("code_challenge", &URL_SAFE_NO_PAD.encode(Sha256::digest(&verifier)))
        .append_pair("code_challenge_method", "S256");
    app.opener().open_url(address.as_str(), None::<&str>).map_err(|error| format!("Your browser didn't open ({error})."))?;

    tokio::select! {
        code = answer_on(&listener, redirect.path(), &state) => Ok(Answer { code: code?, verifier }),
        _ = cancelled => Err("cancelled".into()),
        _ = tokio::time::sleep(PATIENCE) => Err("The sign-in took too long. Try again.".into()),
    }
}

#[tauri::command]
pub async fn cancel_sign_in(pending: State<'_, Pending>) -> Result<(), ()> {
    pending.0.lock().await.take();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(target: &str) -> Option<Result<String, String>> {
        code_in(&format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"), "/sign-in", "right")
    }

    #[test]
    fn takes_the_code_that_answers_this_sign_in() {
        assert_eq!(read("/sign-in?code=a%2Bb&state=right"), Some(Ok("a+b".into())));
    }

    #[test]
    fn ignores_what_another_page_could_send() {
        assert_eq!(read("/sign-in?code=theirs&state=wrong"), None);
        assert_eq!(read("/sign-in?code=theirs"), None);
        assert_eq!(read("/favicon.ico"), None);
        assert_eq!(code_in("", "/sign-in", "right"), None);
        assert_eq!(code_in("POST /sign-in?code=a&state=right HTTP/1.1", "/sign-in", "right"), None);
    }

    #[test]
    fn passes_on_why_authentik_refused() {
        assert_eq!(read("/sign-in?error=access_denied&error_description=Not+allowed&state=right"), Some(Err("Not allowed".into())));
    }

    #[test]
    fn waits_past_other_requests_for_the_answer() {
        tauri::async_runtime::block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let address = listener.local_addr().unwrap();
            let browser = async {
                for target in ["/favicon.ico", "/sign-in?code=good&state=right"] {
                    let mut stream = TcpStream::connect(address).await.unwrap();
                    stream.write_all(format!("GET {target} HTTP/1.1\r\n\r\n").as_bytes()).await.unwrap();
                    let mut page = String::new();
                    stream.read_to_string(&mut page).await.unwrap();
                }
            };
            let (code, ()) = tokio::join!(answer_on(&listener, "/sign-in", "right"), browser);
            assert_eq!(code, Ok("good".into()));
        });
    }
}
