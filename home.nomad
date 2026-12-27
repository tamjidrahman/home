# home — the home stack: API (FastAPI/Python) + UI (the app in app/, as a page).
#
# Two task groups in one job:
#   - api: home-api container, port 8000, talks to Home Assistant.
#   - ui:  home-ui container, port 3000, browser-facing UI.
#
# Vhosts (api.basha.cloud + home.basha.cloud) are auto-rendered from
# Consul by consul-template — use dynamic ports.
#
# home.basha.cloud asks for an Authentik sign-in (meta.auth = "forward").
# The page passes Authentik's signed assertion to the API, which checks it
# and then talks to Home Assistant with its own token.
#
# Secrets (SERVICE_HOMEASSISTANT_TOKEN, the Authentik provider's
# AUTHENTIK_CLIENT_ID and AUTHENTIK_CLIENT_SECRET, the Spotify app's
# SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET, ANTHROPIC_API_KEY, and DICTATION_KEY) come from Vault at
# `secret/services/home` via workload identity — see the `identity` +
# `vault` + `template` blocks on the api task below.
# CI no longer passes them as `-var`.
# Home Assistant's address and the phone app's Authentik client are not secrets
# and are set in that template.
#
# config.toml is baked into the home-api image by Dockerfile (COPY), so
# no host file or template needed at runtime.

variable "tag" {
  type        = string
  default     = "latest"
  description = "Image tag — CI passes the commit SHA."
}

job "home" {
  region      = "global"
  datacenters = ["home"]
  type        = "service"

  # Start the new version beside the old one and stop the old one only when
  # the new one is healthy, so neither service ever leaves Consul: Pi-hole
  # drops the name of a service that does, and clients remember the miss.
  # For that while each service has two instances, so atlas's Caddy template
  # must write one site per hostname, not one per instance.
  update {
    canary           = 1
    auto_promote     = true
    min_healthy_time = "15s"
  }

  group "api" {
    count = 1

    constraint {
      attribute = "${meta.role}"
      value     = "shared"
    }

    network {
      mode = "host"
      port "http" { to = 8000 }
    }

    task "api" {
      driver = "docker"

      # Keep serving after leaving Consul until Caddy has dropped the address.
      shutdown_delay = "15s"

      config {
        image = "git.basha.cloud/tamjid/home-api:${var.tag}"
        ports = ["http"]
      }

      # Workload identity → Vault. Nomad signs a JWT with aud="vault.io";
      # Vault's JWT auth role "home-service" trusts it (bound to
      # nomad_job_id=home) and returns a token with read on
      # secret/data/services/home.
      identity {
        name = "vault_default"
        aud  = ["vault.io"]
        ttl  = "1h"
      }

      vault {
        role = "home-service"
        # A replaced token must not restart the task: the template below restarts
        # it when a secret really changes.
        change_mode = "noop"
      }

      # Pull the env from Vault at task start; written to secrets/env
      # (private to the task), exposed as process env via env=true.
      # The address must be https: Caddy answers http with a redirect and closes
      # the connection, so every read would look the name up again until Pi-hole
      # rate-limits the API.
      template {
        data = <<EOF
{{ with secret "secret/data/services/home" }}
HOMEASSISTANT_URL=https://homeassistant.basha.cloud
PHONE_OIDC_ISSUER=https://sso.tamjid.io/application/o/home-mobile/
PHONE_OIDC_CLIENT_ID=home-mobile
DICTATION_URL=https://dictation.basha.cloud
MCP_URL=https://api.tamjid.io/mcp
MCP_OIDC_ISSUER=https://sso.tamjid.io/application/o/home-mcp/
MCP_OIDC_CLIENT_ID=home-mcp
SERVICE_HOMEASSISTANT_TOKEN={{ .Data.data.service_token }}
{{ with .Data.data.authentik_client_id }}AUTHENTIK_CLIENT_ID={{ . }}{{ end }}
{{ with .Data.data.authentik_client_secret }}AUTHENTIK_CLIENT_SECRET={{ . }}{{ end }}
{{ with .Data.data.spotify_client_id }}SPOTIFY_CLIENT_ID={{ . }}{{ end }}
{{ with .Data.data.spotify_client_secret }}SPOTIFY_CLIENT_SECRET={{ . }}{{ end }}
{{ with .Data.data.anthropic_api_key }}ANTHROPIC_API_KEY={{ . }}{{ end }}
{{ with .Data.data.dictation_key }}DICTATION_KEY={{ . }}{{ end }}
{{ end }}
EOF
        destination = "secrets/env"
        env         = true
      }

      resources {
        cpu    = 200
        memory = 256
      }

      service {
        name = "home-api"
        port = "http"
        tags = ["http", "home", "vhost"]
        meta {
          hostname = "api.basha.cloud"
          # On the internet, through the relay. The API answers only /mcp there, as
          # long as MCP_URL above names the same host.
          public_hostname = "api.tamjid.io"
          scheme          = "http"
        }
        # /health is the only path the API serves without a sign-in.
        check {
          type     = "http"
          path     = "/health"
          interval = "10s"
          timeout  = "2s"
        }
      }
    }
  }

  group "ui" {
    count = 1

    constraint {
      attribute = "${meta.role}"
      value     = "shared"
    }

    network {
      mode = "host"
      port "http" { to = 3000 }
    }

    task "ui" {
      driver = "docker"

      # Keep serving after leaving Consul until Caddy has dropped the address.
      shutdown_delay = "15s"

      config {
        image = "git.basha.cloud/tamjid/home-ui:${var.tag}"
        ports = ["http"]
      }

      # The page's server calls the API; the browser never does.
      env {
        API_URL = "https://api.basha.cloud"
      }

      resources {
        cpu    = 200
        memory = 256
      }

      service {
        name = "home-ui"
        port = "http"
        tags = ["http", "home", "vhost"]
        meta {
          hostname = "home.basha.cloud"
          scheme   = "http"
          # Caddy asks Authentik before it serves this vhost. Authentik needs
          # a proxy provider for it, in "forward auth (single application)" mode.
          auth     = "forward"
        }
        check {
          type     = "http"
          path     = "/"
          interval = "10s"
          timeout  = "2s"
        }
      }
    }
  }
}
