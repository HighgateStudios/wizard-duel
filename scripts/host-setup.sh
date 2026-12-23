#!/usr/bin/env bash
# One-time host setup for Wizard Duel (Ubuntu 26.04). This is the only thing that needs root.
#   sudo bash scripts/host-setup.sh
# Safe to run again.
#
#   1. Installs Docker, Compose, and buildx from Ubuntu's archive (skips what is present).
#   2. If there is an NVIDIA GPU: adds NVIDIA's apt repo, installs the Container Toolkit,
#      registers it with Docker, and restarts Docker.
#   3. Lets the calling user reach Docker now (socket ACL) and after a re-login (docker group).
#      Note: access to the Docker socket is equivalent to root on this machine.
set -euo pipefail

TOOLKIT_VERSION=1.20.3-1
KEY_FPR=C95B321B61E88C1809C4F759DDCAE044F796ECB0
KEYRING=/usr/share/keyrings/nvidia-container-toolkit.gpg

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo: sudo bash $0" >&2; exit 1; }
TARGET_USER=${SUDO_USER:-}
[ -n "$TARGET_USER" ] && [ "$TARGET_USER" != root ] || { echo "Run through sudo from your own account." >&2; exit 1; }

apt_install() { DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=300 install -y --no-install-recommends "$@"; }

echo "==> Docker, Compose, buildx, git"
apt-get -o DPkg::Lock::Timeout=300 update
apt_install docker.io docker-compose-v2 docker-buildx git acl wget gpg ca-certificates

if command -v nvidia-smi >/dev/null && nvidia-smi -L >/dev/null 2>&1; then
  echo "==> NVIDIA Container Toolkit $TOOLKIT_VERSION"
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  wget -qO "$tmp/key.asc" https://nvidia.github.io/libnvidia-container/gpgkey
  got=$(gpg --homedir "$tmp" --show-keys --with-colons "$tmp/key.asc" 2>/dev/null | awk -F: '$1=="fpr"{print $10; exit}')
  [ "$got" = "$KEY_FPR" ] || { echo "Unexpected NVIDIA signing key: $got" >&2; exit 1; }
  gpg --homedir "$tmp" --yes --dearmor -o "$KEYRING" "$tmp/key.asc"
  chmod 644 "$KEYRING"
  echo "deb [arch=$(dpkg --print-architecture) signed-by=$KEYRING] https://nvidia.github.io/libnvidia-container/stable/deb/$(dpkg --print-architecture) /" \
    > /etc/apt/sources.list.d/nvidia-container-toolkit.list
  apt-get -o DPkg::Lock::Timeout=300 update
  apt_install "nvidia-container-toolkit=$TOOLKIT_VERSION" "nvidia-container-toolkit-base=$TOOLKIT_VERSION" \
              "libnvidia-container-tools=$TOOLKIT_VERSION" "libnvidia-container1=$TOOLKIT_VERSION"
  nvidia-ctk runtime configure --runtime=docker
  if [ -n "$(docker ps -q)" ]; then
    echo "!! Containers are running, so Docker was NOT restarted. When ready: sudo systemctl restart docker"
  else
    systemctl daemon-reload
    systemctl restart docker
  fi
else
  echo "==> No working NVIDIA GPU found: skipping the toolkit (software rendering will be used)"
fi

echo "==> Docker access for $TARGET_USER"
usermod -aG docker "$TARGET_USER"
setfacl -m "u:$TARGET_USER:rw" /run/docker.sock

docker info --format 'Docker {{.ServerVersion}}, runtimes: {{range $k, $v := .Runtimes}}{{$k}} {{end}}'
echo "==> Host setup complete"
