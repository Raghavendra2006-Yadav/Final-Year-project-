FROM python:3.12-slim-bookworm
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends openjdk-17-jre-headless libgomp1 && rm -rf /var/lib/apt/lists/*
COPY ops/requirements.txt .
RUN pip install --no-cache-dir torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir -r requirements.txt
COPY ops/*.py ops/
RUN useradd -m -u 10001 observer
USER 10001
EXPOSE 8000
CMD ["uvicorn","ops.service:app","--host","0.0.0.0","--port","8000"]
