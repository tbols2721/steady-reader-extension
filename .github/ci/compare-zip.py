"""Compare payloads across release-runner timestamps without extracting files."""
import hashlib
import sys
import zipfile

def payload(path):
    result = {}
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        if len(infos) > 1024 or sum(i.file_size for i in infos) > 64 * 1024 * 1024:
            raise ValueError("Unexpected release archive size")
        for item in infos:
            if item.filename in result:
                raise ValueError("Duplicate archive path")
            with archive.open(item) as stream:
                result[item.filename] = hashlib.file_digest(stream, "sha256").digest()
    return result

if __name__ == "__main__" and payload(sys.argv[1]) != payload(sys.argv[2]):
    sys.exit("Published payload differs: increase the version; do not replace assets.")
