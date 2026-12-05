from datetime import datetime, timedelta, timezone

from network_intelligence.analysis import find_shared_ip_groups
from network_intelligence.ip import client_ip, ip_key, is_public, mask_ip

T0 = datetime(2026, 12, 5, 10, 0, tzinfo=timezone.utc)


def test_client_ip_ignores_spoofed_forwarded_for_unless_proxies_are_trusted():
    assert client_ip("8.8.8.8", "1.2.3.4", 0) == "8.8.8.8"
    assert client_ip("10.0.0.2", "9.9.9.9", 1) == "9.9.9.9"
    assert client_ip("10.0.0.2", "6.6.6.6, 9.9.9.9", 1) == "9.9.9.9"  # a client-prepended fake entry is ignored
    assert client_ip("10.0.0.3", "9.9.9.9, 10.0.0.2", 2) == "9.9.9.9"
    assert client_ip("8.8.8.8", "not-an-ip", 1) == "8.8.8.8"
    assert client_ip("garbage", "", 0) is None


def test_ipv6_is_compared_by_slash64_and_masked_for_display():
    assert ip_key("2001:db8:1:2::1") == ip_key("2001:db8:1:2:aaaa:bbbb:cccc:dddd")
    assert ip_key("2001:db8:1:3::1") != ip_key("2001:db8:1:2::1")
    assert mask_ip("203.0.113.77") == "203.0.x.x" and mask_ip("2001:db8:1:2::1").startswith("2001:0db8:0001")


def test_only_global_addresses_are_correlated():
    assert is_public("8.8.8.8") and is_public("1.1.1.1")
    for ip in ("192.168.1.5", "10.0.0.1", "127.0.0.1", "203.0.113.5", "fe80::1"):
        assert not is_public(ip)


def s(aid, student, ip="8.8.8.8", start=0, minutes=30):
    return {"attempt_id": aid, "student_id": student, "name": student, "ip_key": ip,
            "start": T0 + timedelta(minutes=start), "end": T0 + timedelta(minutes=start + minutes)}


def test_overlapping_students_on_same_ip_form_a_group_with_uncertainty():
    g = find_shared_ip_groups([s("a1", "alice"), s("b1", "bob", start=5)])
    assert len(g) == 1 and g[0]["uncertainty"] == "high" and len(g[0]["members"]) == 2
    assert any("اثبات نمی‌کند" in n for n in g[0]["notes"])


def test_non_overlapping_other_ip_or_same_student_are_not_grouped():
    assert find_shared_ip_groups([s("a1", "alice"), s("b1", "bob", start=60)]) == []
    assert find_shared_ip_groups([s("a1", "alice"), s("b1", "bob", ip="1.1.1.1")]) == []
    assert find_shared_ip_groups([s("a1", "alice"), s("a2", "alice", start=1)]) == []
    assert find_shared_ip_groups([s("a1", "alice", minutes=10), s("b1", "bob", start=10, minutes=10)]) == []  # touching, no overlap


def test_large_groups_are_flagged_as_likely_institutional_nat():
    g = find_shared_ip_groups([s(f"a{i}", f"user{i}") for i in range(7)])
    assert g[0]["uncertainty"] == "very_high" and "NAT" in g[0]["notes"][0]
