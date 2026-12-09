"""Snapshot storage backends.

Development default: files under ``MEDIA_ROOT`` served by Django only through the
authenticated snapshot view (``/api/v1/attempts/<id>/snapshots/<id>/image/``), never by
a public static URL. Production can switch to S3-compatible object storage and, if
desired, hand out short-lived presigned URLs instead of proxying bytes.
"""

from __future__ import annotations

from pathlib import Path

import boto3
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError
from django.conf import settings


class StorageError(RuntimeError):
    pass


class LocalSnapshotStorage:
    backend = "local"

    def __init__(self):
        # MEDIA_ROOT may be a str when overridden via settings/tests.
        self.base = Path(settings.MEDIA_ROOT)

    def save(self, name: str, data: bytes) -> str:
        path = self.base / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return name

    def read(self, name: str) -> bytes:
        try:
            return (self.base / name).read_bytes()
        except OSError as exc:
            raise StorageError("missing") from exc

    def delete(self, name: str) -> None:
        try:
            (self.base / name).unlink()
        except OSError:
            pass

    def presigned_url(self, name: str, expires: int = 300):  # local backend cannot presign
        return None


class S3SnapshotStorage:
    backend = "s3"

    def __init__(self):
        if not settings.SNAPSHOT_S3_BUCKET:
            raise StorageError("SNAPSHOT_S3_BUCKET is required when SNAPSHOT_STORAGE=s3")
        self.bucket = settings.SNAPSHOT_S3_BUCKET
        self.client = boto3.client(
            "s3",
            endpoint_url=settings.SNAPSHOT_S3_ENDPOINT or None,
            region_name=settings.SNAPSHOT_S3_REGION or None,
            config=BotoConfig(signature_version="s3v4", retries={"max_attempts": 3}),
        )

    def save(self, name: str, data: bytes) -> str:
        self.client.put_object(
            Bucket=self.bucket,
            Key=name,
            Body=data,
            ContentType="image/jpeg",
            # Snapshots are private evidence: never cacheable by a shared proxy.
            CacheControl="private, no-store",
        )
        return name

    def read(self, name: str) -> bytes:
        try:
            obj = self.client.get_object(Bucket=self.bucket, Key=name)
        except ClientError as exc:
            raise StorageError("missing") from exc
        return obj["Body"].read()

    def delete(self, name: str) -> None:
        try:
            self.client.delete_object(Bucket=self.bucket, Key=name)
        except ClientError:
            pass

    def presigned_url(self, name: str, expires: int = 300):
        return self.client.generate_presigned_url(
            "get_object", Params={"Bucket": self.bucket, "Key": name}, ExpiresIn=expires
        )


_storage = None


def get_storage():
    global _storage
    if _storage is None:
        kind = (settings.SNAPSHOT_STORAGE or "local").lower()
        _storage = S3SnapshotStorage() if kind == "s3" else LocalSnapshotStorage()
    return _storage


def reset_storage_cache() -> None:
    """Used by tests and by ``override_settings``."""
    global _storage
    _storage = None
