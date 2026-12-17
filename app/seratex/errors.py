"""Errors sent to the browser as JSON responses."""


class ApiError(Exception):
    """An error with an HTTP status code and a message that is safe to show."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message
