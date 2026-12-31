import os
from pathlib import Path

if os.name == "nt":
    import msvcrt
else:
    import fcntl


class DatabaseInUse(RuntimeError):
    pass


class DatabaseLease:
    """Reserve a database for one server before reading or changing its state."""

    def __init__(self, database: Path):
        self.path = database.with_name(database.name + ".lock")
        self.file = None

    def __enter__(self):
        lock = self.path.open("a+b")
        try:
            lock.seek(0)
            if os.name == "nt":
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            lock.close()
            raise DatabaseInUse(
                f"База уже открыта сервером или недоступна для блокировки: {self.path}"
            ) from error
        self.file = lock
        return self

    def __exit__(self, *_exc_info):
        self.file.close()
