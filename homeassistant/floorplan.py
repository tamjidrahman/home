"""Turns the vacuum's scan of the house into a floor plan an app can draw.

The scan is a grid of 5 cm cells, ragged where the vacuum met chair legs and
clutter. The plan redraws it on one coarser grid of blocks shared by every room,
so walls come out straight and line up with each other.
"""

import base64
from collections import Counter

# Cells along a block's side: 30 cm.
BLOCK = 6
# Notches and bumps narrower than this many blocks are clutter, not walls.
_DETAIL = 3
# Blocks kept clear around the dock when a room's name is placed.
_DOCK_CLEAR = 1
# A name is about this many times wider than it is tall.
_NAME_SHAPE = 2.5

Block = tuple[int, int]
Point = tuple[float, float]


def _filled(cells: set[Block]) -> set[Block]:
    """The shape without its holes, which are furniture."""
    xs, ys = [x for x, _ in cells], [y for _, y in cells]
    left, right, top, bottom = min(xs) - 1, max(xs) + 1, min(ys) - 1, max(ys) + 1
    outside, queue = {(left, top)}, [(left, top)]
    while queue:
        x, y = queue.pop()
        for near in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if left <= near[0] <= right and top <= near[1] <= bottom and near not in cells and near not in outside:
                outside.add(near)
                queue.append(near)
    return {(x, y) for x in range(left, right + 1) for y in range(top, bottom + 1)} - outside


def _wide(blocks: set[Block]) -> set[Block]:
    """The parts that a square of _DETAIL blocks fits into."""
    square = [(dx, dy) for dx in range(_DETAIL) for dy in range(_DETAIL)]
    corners = {(x, y) for x, y in blocks if all((x + dx, y + dy) in blocks for dx, dy in square)}
    return {(x + dx, y + dy) for x, y in corners for dx, dy in square}


def _squared(blocks: set[Block], others: set[Block]) -> set[Block]:
    """The shape with its small notches filled and small bumps cut, in one piece."""
    xs, ys = [x for x, _ in blocks], [y for _, y in blocks]
    around = {
        (x, y)
        for x in range(min(xs) - _DETAIL, max(xs) + _DETAIL + 1)
        for y in range(min(ys) - _DETAIL, max(ys) + _DETAIL + 1)
    }
    left = _wide(around - _wide(around - blocks) - others)
    largest: set[Block] = set()
    while left:
        queue = [left.pop()]
        piece = set(queue)
        while queue:
            x, y = queue.pop()
            for near in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if near in left:
                    left.remove(near)
                    piece.add(near)
                    queue.append(near)
        largest = max(largest, piece, key=len)
    return largest


def _outline(blocks: set[Block]) -> list[Block]:
    """The corners of a shape that has no holes, in order."""
    edges: dict[Block, list[Block]] = {}
    for x, y in blocks:
        for beside, start, end in (
            ((x, y - 1), (x, y), (x + 1, y)),
            ((x + 1, y), (x + 1, y), (x + 1, y + 1)),
            ((x, y + 1), (x + 1, y + 1), (x, y + 1)),
            ((x - 1, y), (x, y + 1), (x, y)),
        ):
            if beside not in blocks:
                edges.setdefault(start, []).append(end)

    first = point = min(edges)
    heading = None
    corners = []
    while True:
        ends = edges[point]
        # Where two blocks touch only at a corner, turn right to stay on this one.
        turn = (-heading[1], heading[0]) if heading else None
        following = next((end for end in ends if (end[0] - point[0], end[1] - point[1]) == turn), ends[0])
        ends.remove(following)
        towards = (following[0] - point[0], following[1] - point[1])
        if towards != heading:
            corners.append(point)
        heading, point = towards, following
        if point == first:
            return corners


def _name_space(blocks: set[Block]) -> tuple[Point, int]:
    """The middle and width of the open rectangle that suits a name best."""
    best, space = (0.0, 0), ((0.0, 0.0), 0)
    for x, y in sorted(blocks):
        width, height = None, 0
        while (x, y + height) in blocks:
            run = 0
            while (x + run, y + height) in blocks and (width is None or run < width):
                run += 1
            width, height = run, height + 1
            score = (min(width, height * _NAME_SHAPE), width * height)
            if score > best:
                best, space = score, ((x + width / 2, y + height / 2), width)
    return space


def floor_plan(scan: dict) -> dict:
    """Rooms, dock and vacuum, measured in blocks with y pointing down as screens draw it."""
    left, bottom = scan["size"][:2]
    cell = scan["size"][6]
    side = cell * BLOCK
    names = {segment[0]: base64.b64decode(segment[4] or "").decode() for segment in scan["segments"]}

    # Blocks are counted from the vacuum's own origin, so the plan holds still
    # while the scan's edges move.
    counts: dict[Block, Counter] = {}
    offset_x, offset_y = round(left / cell), round(bottom / cell)
    for room in names:
        runs = scan["data"].get(str(room), [])
        cells = {(x + i, y) for x, y, length in zip(runs[::3], runs[1::3], runs[2::3]) for i in range(length)}
        for x, y in _filled(cells) if cells else ():
            counts.setdefault(((x + offset_x) // BLOCK, -((y + offset_y) // BLOCK) - 1), Counter())[room] += 1

    rooms: dict[int, set[Block]] = {}
    for block, votes in counts.items():
        room, _ = votes.most_common(1)[0]
        if votes.total() * 2 >= BLOCK * BLOCK:
            rooms.setdefault(room, set()).add(block)
    squared = {}
    for room, blocks in rooms.items():
        others = set().union(*(theirs for other, theirs in {**rooms, **squared}.items() if other != room))
        squared[room] = _squared(_filled(blocks), others)
    rooms = {room: blocks for room, blocks in squared.items() if blocks}
    if not rooms:
        raise ValueError("the scan has no rooms")

    every = set().union(*rooms.values())
    min_x, min_y = min(x for x, _ in every), min(y for _, y in every)

    def place(position) -> list[float] | None:
        if not position:
            return None
        x, y = position[:2]
        return [round(x / side - min_x, 2), round(-y / side - min_y, 2)]

    dock = place(scan.get("charger_position"))
    by_dock = {
        (int(dock[0]) + min_x + dx, int(dock[1]) + min_y + dy)
        for dx in range(-_DOCK_CLEAR, _DOCK_CLEAR + 1)
        for dy in range(-_DOCK_CLEAR, _DOCK_CLEAR + 1)
    } if dock else set()

    def draw(room: int, blocks: set[Block]) -> dict:
        (x, y), width = _name_space(blocks - by_dock or blocks)
        return {
            "name": names[room],
            "outline": [[x - min_x, y - min_y] for x, y in _outline(_filled(blocks))],
            "label": {"x": x - min_x, "y": y - min_y, "width": width},
            "in_job": room in (scan.get("active_segments") or []),
        }

    return {
        "width": max(x for x, _ in every) + 1 - min_x,
        "height": max(y for _, y in every) + 1 - min_y,
        "rooms": [draw(room, blocks) for room, blocks in rooms.items()],
        "dock": dock,
        "vacuum": place(scan.get("robot_position")),
    }
