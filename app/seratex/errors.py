"""Galat yang dikirim ke browser sebagai respons JSON."""


class ApiError(Exception):
    """Galat dengan kode status HTTP dan pesan yang aman ditampilkan ke pengguna."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message
