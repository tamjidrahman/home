# home — the home stack: API (FastAPI/Python) + UI (Next.js).
#
# Two task groups in one job:
#   - api: home-api container, port 8000, talks to Home Assistant.
#   - ui:  home-ui container, port 3000, browser-facing UI.
#
# Vhosts (api.basha.cloud + home.basha.cloud) are auto-rendered from
# Consul by consul-template — use dynamic ports.
#
# Secrets (HOMEASSISTANT_URL, SERVICE_HOMEASSISTANT_TOKEN) are passed as
# job vars from CI for now. TODO: switch to Vault `template { vault {} }`
# once Vault AppRole is wired up.
#
# config.toml is baked into the home-api image by Dockerfile (COPY), so
# no host file or template needed at runtime.

variable "tag" {
  type        = string
  default     = "latest"
  description = "Image tag — CI passes the commit SHA."
}

variable "homeassistant_url" {
  type        = string
  default     = ""
  description = "Home Assistant base URL (e.g. http://192.168.50.180:8123). CI passes from secrets."
}

variable "ha_service_token" {
  type        = string
  default     = ""
  description = "Long-lived HA token for the api service. CI passes from secrets."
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

      env {
        HOMEASSISTANT_URL           = var.homeassistant_url
        SERVICE_HOMEASSISTANT_TOKEN = var.ha_service_token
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
