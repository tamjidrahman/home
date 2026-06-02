# home — the home stack: API (FastAPI/Python) + UI (Next.js).
#
# Two task groups in one job:
#   - api: home-api container, port 8000, talks to Home Assistant.
#   - ui:  home-ui container, port 3000, browser-facing UI.
#
# Vhosts (api.basha.cloud + home.basha.cloud) are auto-rendered from
# Consul by consul-template — use dynamic ports.
#
# Secrets (HOMEASSISTANT_URL, SERVICE_HOMEASSISTANT_TOKEN) come from
# Vault at `secret/services/home` via workload identity — see the
# `identity` + `vault` + `template` blocks on the api task below.
# CI no longer passes them as `-var`.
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
      }

      # Pull the env from Vault at task start; written to secrets/env
      # (private to the task), exposed as process env via env=true.
      template {
        data = <<EOF
{{ with secret "secret/data/services/home" }}
HOMEASSISTANT_URL={{ .Data.data.homeassistant_url }}
SERVICE_HOMEASSISTANT_TOKEN={{ .Data.data.service_token }}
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
          scheme   = "http"
        }
        # `/` returns 401 (auth required); /openapi.json is the stable
        # unauthenticated FastAPI endpoint.
        check {
          type     = "http"
          path     = "/openapi.json"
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

      config {
        image = "git.basha.cloud/tamjid/home-ui:${var.tag}"
        ports = ["http"]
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
