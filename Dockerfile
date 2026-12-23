# Wizard Duel dev container: every project tool, all pinned.
FROM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6

ARG BLENDER_VERSION=4.5.18
ARG BLENDER_SHA256=1109ac2261edee8d1074283ddefc6f150a7590e1d6c73ac00144ce64cc81ffad
# Keep these two equal to the versions in package.json.
ARG PLAYWRIGHT_VERSION=1.66.1
ARG GLTF_TRANSFORM_VERSION=4.5.1

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PYTHONDONTWRITEBYTECODE=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false

# Runtime libraries for headless Blender, plus Python and small utilities.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git xz-utils procps \
      python3 python3-venv \
      libx11-6 libxi6 libxxf86vm1 libxfixes3 libxrender1 libxkbcommon0 \
      libgl1 libegl1 libgles2 libsm6 libice6 libgomp1 libdbus-1-3 \
    && rm -rf /var/lib/apt/lists/*

# Blender (official build, checksum verified)
RUN curl -fsSL -o /tmp/blender.tar.xz \
      "https://download.blender.org/release/Blender${BLENDER_VERSION%.*}/blender-${BLENDER_VERSION}-linux-x64.tar.xz" \
    && echo "${BLENDER_SHA256}  /tmp/blender.tar.xz" | sha256sum -c - \
    && mkdir -p /opt/blender \
    && tar -xJf /tmp/blender.tar.xz -C /opt/blender --strip-components=1 \
    && rm /tmp/blender.tar.xz \
    && ln -s /opt/blender/blender /usr/local/bin/blender

# Python for the texture scripts (Blender bundles its own interpreter for the model scripts)
COPY docker/requirements.txt /opt/requirements.txt
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r /opt/requirements.txt
ENV PATH=/opt/venv/bin:$PATH

# glTF-Transform CLI, and Chromium with its system dependencies
RUN npm install -g "@gltf-transform/cli@${GLTF_TRANSFORM_VERSION}" "playwright@${PLAYWRIGHT_VERSION}" \
    && playwright install --with-deps chromium \
    && chmod -R a+rX "$PLAYWRIGHT_BROWSERS_PATH" \
    && rm -rf /var/lib/apt/lists/* /root/.npm

# Compose runs the container as the host user, so give any uid a writable home.
RUN mkdir -p /home/dev && chmod 1777 /home/dev
ENV HOME=/home/dev

WORKDIR /app
EXPOSE 5173
CMD ["bash", "docker/start.sh"]
