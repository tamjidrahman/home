FROM python:3.12-slim

WORKDIR /app

# Install poetry
RUN pip install --no-cache-dir poetry

# Copy dependency files
COPY pyproject.toml poetry.lock ./

# Install dependencies (no dev, no virtualenv in container)
RUN poetry config virtualenvs.create false && \
    poetry install --no-interaction --no-ansi --without dev --no-root

# Copy application code
COPY homeassistant/ ./homeassistant/
COPY api.py dictation.py music_ask.py spotify.py config.toml ./

# Set config path to use bundled config
ENV HOME_CONFIG_PATH=/app/config.toml

EXPOSE 8000

CMD ["uvicorn", "api:app", "--host", "0.0.0.0", "--port", "8000"]
