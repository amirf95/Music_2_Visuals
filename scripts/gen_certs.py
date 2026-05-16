"""Generate a self-signed TLS certificate for local HTTPS development.

Usage:
    python scripts/gen_certs.py

Outputs:
    certs/localhost.key   — private key
    certs/localhost.crt   — self-signed certificate (valid 1 year)
"""

import datetime
import ipaddress
from pathlib import Path


def main():
    try:
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID
    except ImportError:
        print("ERROR: cryptography package not found.")
        print("Install it with:  pip install cryptography")
        raise SystemExit(1)

    certs_dir = Path(__file__).parent.parent / "certs"
    certs_dir.mkdir(exist_ok=True)

    key_path = certs_dir / "localhost.key"
    crt_path = certs_dir / "localhost.crt"

    # Generate RSA private key
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])

    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(datetime.datetime.utcnow())
        .not_valid_after(datetime.datetime.utcnow() + datetime.timedelta(days=365))
        .add_extension(
            x509.SubjectAlternativeName([
                x509.DNSName("localhost"),
                x509.IPAddress(ipaddress.ip_address("127.0.0.1")),
            ]),
            critical=False,
        )
        .sign(key, hashes.SHA256())
    )

    key_path.write_bytes(
        key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.TraditionalOpenSSL,
            serialization.NoEncryption(),
        )
    )
    crt_path.write_bytes(cert.public_bytes(serialization.Encoding.PEM))

    print(f"Certificate : {crt_path}")
    print(f"Private key : {key_path}")
    print()
    print("Add to Spotify Dashboard redirect URIs:")
    print("  https://localhost:8420/api/spotify/callback")
    print()
    print("Update your .env:")
    print("  SPOTIFY_REDIRECT_URI=https://localhost:8420/api/spotify/callback")
    print()
    print("Start the server with HTTPS:")
    print("  python -m easey_glyph --ssl")


if __name__ == "__main__":
    main()
