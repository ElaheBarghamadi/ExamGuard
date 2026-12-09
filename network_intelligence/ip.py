"""Pure IP helpers (no Django imports)."""
import ipaddress


def client_ip(remote_addr, forwarded_for="", trusted_proxies=0):
    """Client address. X-Forwarded-For is honoured only for the configured number of trusted proxies in front of us."""
    candidate = remote_addr
    if trusted_proxies > 0 and forwarded_for:
        parts = [p.strip() for p in forwarded_for.split(",") if p.strip()]
        if len(parts) >= trusted_proxies:
            candidate = parts[-trusted_proxies]
    try:
        return str(ipaddress.ip_address(candidate))
    except ValueError:
        try:
            return str(ipaddress.ip_address(remote_addr))
        except ValueError:
            return None


def ip_key(ip):
    """Comparison key: IPv6 privacy addresses rotate inside a /64, so IPv6 is compared by its /64 prefix."""
    a = ipaddress.ip_address(ip)
    if a.version == 6:
        return str(ipaddress.ip_network(f"{a}/64", strict=False))
    return str(a)


def mask_ip(ip):
    """Reduced-precision form for display in events: 203.0.x.x / 2001:db8:1::"""
    a = ipaddress.ip_address(ip)
    if a.version == 4:
        o = str(a).split(".")
        return f"{o[0]}.{o[1]}.x.x"
    h = a.exploded.split(":")
    return f"{h[0]}:{h[1]}:{h[2]}::"


def is_public(ip):
    """Only globally routable addresses are meaningful for cross-participant correlation."""
    try:
        return ipaddress.ip_address(ip).is_global
    except ValueError:
        return False
