//! The sign-in, kept in the Mac's Keychain or the Linux keyring.
//!
//! Everything is one entry: macOS asks permission for each entry an app that is
//! not signed reads, so several would mean several prompts.

use std::collections::BTreeMap;
use std::sync::Mutex;

use keyring::{Entry, Error};
use tauri::State;

type Values = BTreeMap<String, String>;

/// What the entry holds, once it has been read.
#[derive(Default)]
pub struct Secrets(Mutex<Option<Values>>);

fn entry() -> Result<Entry, String> {
    Entry::new("io.tamjid.basha.desktop", "sign-in").map_err(explain)
}

fn explain(error: Error) -> String {
    format!("This computer's keychain can't be used ({error}).")
}

fn read() -> Result<Values, String> {
    match entry()?.get_password() {
        // An entry that can't be parsed holds no sign-in worth keeping.
        Ok(text) => Ok(serde_json::from_str(&text).unwrap_or_default()),
        Err(Error::NoEntry) => Ok(Values::new()),
        Err(error) => Err(explain(error)),
    }
}

fn write(values: &Values) -> Result<(), String> {
    if values.is_empty() {
        return match entry()?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(error) => Err(explain(error)),
        };
    }
    let text = serde_json::to_string(values).map_err(|error| error.to_string())?;
    entry()?.set_password(&text).map_err(explain)
}

impl Secrets {
    fn with<T>(&self, act: impl FnOnce(&mut Values) -> T) -> Result<T, String> {
        let mut held = self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if held.is_none() {
            *held = Some(read()?);
        }
        let values = held.get_or_insert_with(Values::new);
        let before = values.clone();
        let result = act(values);
        if *values != before {
            write(values)?;
        }
        Ok(result)
    }
}

// Each runs off the main thread, since the keychain may stop to ask the person.
#[tauri::command(async)]
pub fn secret_get(key: String, secrets: State<'_, Secrets>) -> Result<Option<String>, String> {
    secrets.with(|values| values.get(&key).cloned())
}

#[tauri::command(async)]
pub fn secret_set(key: String, value: String, secrets: State<'_, Secrets>) -> Result<(), String> {
    secrets.with(|values| {
        values.insert(key, value);
    })
}

#[tauri::command(async)]
pub fn secret_remove(key: String, secrets: State<'_, Secrets>) -> Result<(), String> {
    secrets.with(|values| {
        values.remove(&key);
    })
}
