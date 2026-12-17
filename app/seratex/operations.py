"""
Combines the edits of several people to the same text.

One edit is written as a list of steps that run from the start to the end
of the text:

    positive number   keep this many characters
    negative number   delete this many characters
    string            insert this text

For example, changing "hello world" to "hello big world" is written as
[6, "big ", 5].

If two people edit the same version of a text, transform() adjusts both
edits so that the result is the same, whichever one is applied first. This
technique is known as operational transformation. Its counterpart in the
browser is static/js/editor/operations.js; both must follow exactly the
same rules.

JavaScript measures text in UTF-16 units, in which one emoji counts as two.
To make the positions match, the server keeps text in the same form with
to_units() and converts it back with from_units().
"""

import re


ASTRAL_CHARACTER = re.compile("[\U00010000-\U0010ffff]")


class OperationError(Exception):
    """The edit does not fit the text it is meant for."""


def _split_character(match):
    offset = ord(match.group()) - 0x10000
    high = chr(0xD800 + (offset >> 10))
    low = chr(0xDC00 + (offset & 0x3FF))
    return high + low


def to_units(text):
    return ASTRAL_CHARACTER.sub(_split_character, text)


def from_units(text):
    return text.encode("utf-16-le", "surrogatepass").decode("utf-16-le", "replace")


def parse(raw_operation):
    """Checks an edit from the browser and converts its text to UTF-16 units."""
    if not isinstance(raw_operation, list):
        raise OperationError("The edit is not a list.")

    operation = []

    for step in raw_operation:
        if isinstance(step, str):
            append(operation, to_units(step))
        elif isinstance(step, int) and not isinstance(step, bool):
            append(operation, step)
        else:
            raise OperationError("The edit contains an unknown step.")

    return operation


def append(operation, step):
    """Adds a step, joined with the previous one if it is of the same kind."""
    if step == 0 or step == "":
        return

    if operation:
        last = operation[-1]
        both_text = isinstance(last, str) and isinstance(step, str)
        both_number = isinstance(last, int) and isinstance(step, int)

        if both_text or (both_number and (last > 0) == (step > 0)):
            operation[-1] = last + step
            return

    operation.append(step)


def apply(text, operation):
    pieces = []
    position = 0

    for step in operation:
        if isinstance(step, str):
            pieces.append(step)
            continue

        end = position + abs(step)

        if end > len(text):
            raise OperationError("The edit is longer than the text.")

        if step > 0:
            pieces.append(text[position:end])

        position = end

    if position != len(text):
        raise OperationError("The edit is shorter than the text.")

    return "".join(pieces)


def transform(first, second):
    """
    Adjusts two edits to the same text.

    Returns (first', second') so that applying first and then second' gives
    the same result as second and then first'. If both insert at the same
    position, the text from first comes first.
    """
    first_result = []
    second_result = []
    first_steps = iter(first)
    second_steps = iter(second)
    left = next(first_steps, None)
    right = next(second_steps, None)

    while left is not None or right is not None:
        if isinstance(left, str):
            append(first_result, left)
            append(second_result, len(left))
            left = next(first_steps, None)
            continue

        if isinstance(right, str):
            append(first_result, len(right))
            append(second_result, right)
            right = next(second_steps, None)
            continue

        if left is None or right is None:
            raise OperationError("The edits are for texts of different lengths.")

        length = min(abs(left), abs(right))

        if left > 0 and right > 0:
            append(first_result, length)
            append(second_result, length)
        elif left < 0 and right > 0:
            append(first_result, -length)
        elif left > 0 and right < 0:
            append(second_result, -length)

        # If both delete the same part, there is nothing left to do.
        left = _remaining(left, length, first_steps)
        right = _remaining(right, length, second_steps)

    return first_result, second_result


def _remaining(step, length, steps):
    rest = abs(step) - length

    if rest == 0:
        return next(steps, None)

    return rest if step > 0 else -rest


def transform_position(position, operation):
    """The cursor position after someone else's edit is applied."""
    read = 0
    result = position

    for step in operation:
        if read > position:
            break

        if isinstance(step, str):
            result += len(step)
        elif step > 0:
            read += step
        else:
            result -= min(-step, position - read)
            read += -step

    return result


def difference(old_text, new_text):
    """One edit that changes old_text into new_text."""
    shortest = min(len(old_text), len(new_text))
    start = 0

    while start < shortest and old_text[start] == new_text[start]:
        start += 1

    end = 0

    while end < shortest - start and old_text[-1 - end] == new_text[-1 - end]:
        end += 1

    operation = []
    append(operation, start)
    append(operation, new_text[start:len(new_text) - end])
    append(operation, -(len(old_text) - end - start))
    append(operation, end)
    return operation
