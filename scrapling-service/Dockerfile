FROM python:3.12-slim
# F-06 hardened container deployment (see scrapling-service/README.md):
#   * the crawler backend runs as an unprivileged user,
#   * the service REQUIRES a service credential in this mode — boot fails
#     closed when SCRAPLING_HOST is non-loopback and SCRAPLING_AUTH_TOKEN is
#     unset (enforced by server.py, not only documented),
#   * publish ONLY to host loopback, e.g.
#       docker run -p 127.0.0.1:8765:8765 -e SCRAPLING_AUTH_TOKEN=$(openssl rand -hex 32) ...
#   * keep outbound egress restricted at the network layer where practical —
#     the application guard is the first boundary, not the only one.
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/scrapling-browsers
COPY scrapling-service/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt
RUN useradd --system --uid 10001 --create-home --home-dir /home/scrapling scrapling \
    && mkdir -p /opt/scrapling-browsers \
    && chown -R scrapling:scrapling /opt/scrapling-browsers /app
USER scrapling
RUN scrapling install
COPY --chown=scrapling:scrapling scrapling-service /app/scrapling-service
ENV SCRAPLING_HOST=0.0.0.0
EXPOSE 8765
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import sys,urllib.request; r=urllib.request.urlopen('http://127.0.0.1:8765/health', timeout=4); sys.exit(0 if r.status==200 else 1)"
CMD ["python", "scrapling-service/server.py"]
