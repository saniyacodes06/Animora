from pathlib import Path

from google.cloud import storage

from app.core.config import get_settings


def _bucket(name: str):
    return storage.Client().bucket(name)


def store_video(local_path: Path, job_id) -> str:
    """Upload the MP4 to GCS when a bucket is configured. Returns the stored location."""
    bucket_name = get_settings().gcs_bucket
    if not bucket_name:
        return str(local_path)
    blob_name = f"videos/{job_id}.mp4"
    _bucket(bucket_name).blob(blob_name).upload_from_filename(str(local_path), content_type="video/mp4")
    return f"gs://{bucket_name}/{blob_name}"


def read_video(location: str) -> bytes:
    if not location.startswith("gs://"):
        return Path(location).read_bytes()
    bucket_name, blob_name = location[len("gs://"):].split("/", 1)
    return _bucket(bucket_name).blob(blob_name).download_as_bytes()


def delete_video(location: str) -> None:
    if not location.startswith("gs://"):
        return
    bucket_name, blob_name = location[len("gs://"):].split("/", 1)
    _bucket(bucket_name).blob(blob_name).delete()
