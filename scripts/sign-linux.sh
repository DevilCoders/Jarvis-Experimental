#!/usr/bin/env bash
# Only the public certificate and detached signature are written to disk.
set -euo pipefail
cd "$1"
file=Jarvis-linux-x64.tar.gz
cert=Jarvis-linux.pem
openssl req -new -x509 -newkey rsa:3072 -nodes -sha256 -days 730 \
  -subj '/CN=DevilCoders Jarvis Experimental (self-signed)' \
  -addext 'basicConstraints=critical,CA:FALSE' \
  -addext 'keyUsage=critical,digitalSignature' -addext 'extendedKeyUsage=codeSigning' \
  -keyout /dev/stdout -out "$cert" |
  openssl dgst -sha256 -sign /dev/stdin -out "$file.sig" "$file"
openssl dgst -sha256 -verify <(openssl x509 -in "$cert" -noout -pubkey) \
  -signature "$file.sig" "$file"
