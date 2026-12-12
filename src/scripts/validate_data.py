"""Validate the T1 files and compare the actual 1C CSV export with Golden."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path
from statistics import mean, median
from time import perf_counter

ROOT = Path(__file__).resolve().parents[2]


def read_csv(path, header):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.reader(stream, strict=True)
        if tuple(next(reader, ())) != header:
            raise ValueError(f"{path}: wrong header")
        rows = []
        for number, row in enumerate(reader, 2):
            if len(row) != len(header):
                raise ValueError(f"{path}:{number}: wrong column count")
            rows.append(row)
        return rows


def require(condition, message):
    if not condition:
        raise ValueError(message)


def index(rows, name):
    result = {}
    for key, *rest in rows:
        require(key == key.strip() and 1 <= len(key) <= 24, f"{name}: invalid key {key!r}")
        require(key.casefold() not in result, f"{name}: duplicate key {key!r}")
        result[key.casefold()] = rest
    return result


def strict_date(value):
    if "T" in value:
        parsed = datetime.fromisoformat(value)
    else:
        parsed = date.fromisoformat(value)
    require(parsed.isoformat() == value, f"invalid ISO date: {value!r}")
    return parsed.date() if isinstance(parsed, datetime) else parsed


def validate(folder, cutoff):
    books = index(read_csv(folder / "books.csv", ("book_code","title","author","year","udk")), "books")
    readers = index(read_csv(folder / "readers.csv", ("reader_id","fio","group")), "readers")
    loans = index(read_csv(folder / "loans.csv",
        ("loan_id","reader_id","book_code","issue_date","due_date","return_date")), "loans")
    for title, author, year, udk in books.values():
        require(0 < len(title.strip()) <= 150 and 0 < len(author.strip()) <= 150, "invalid book title or author")
        require(year.isascii() and len(year) == 4 and year.isdigit() and 1000 <= int(year) <= cutoff.year,
                f"invalid year {year!r}")
        require(0 < len(udk.strip()) <= 32, f"invalid UDK {udk!r}")
    for name, group in readers.values():
        require(0 < len(name.strip()) <= 150 and 0 < len(group.strip()) <= 150, "invalid reader or group")
    previous = defaultdict(list)
    details = []
    active = active_late = 0
    durations = []
    for key, (reader, book, issue, due, back) in loans.items():
        require(reader.casefold() in readers and book.casefold() in books, f"{key}: bad foreign key")
        start, deadline, end = strict_date(issue), strict_date(due), strict_date(back) if back else None
        require(start <= deadline and (end is None or datetime.fromisoformat(issue) <= datetime.fromisoformat(back)),
                f"{key}: bad date order")
        for other_start, other_end in previous[book.casefold()]:
            require(not ((other_end is None or other_end > start)
                and (end is None or other_start < end)), f"{key}: overlapping loans")
        previous[book.casefold()].append((start,end))
        if start > cutoff:
            continue
        is_active = end is None or end > cutoff
        active += is_active
        days = max(0, ((cutoff if is_active else end)-deadline).days)
        if days:
            active_late += is_active
            durations.append(days)
            details.append((reader,book,str(days)))
    summary = {
        "volumes": {"copies":len(books), "readers":len(readers), "loans":len(loans)},
        "active":active, "active_overdue":active_late, "overdue_total":len(details),
        "active_overdue_share": 100*active_late/active if active else None,
        "average_days":mean(durations) if durations else None,
        "median_days":median(durations) if durations else None,
    }
    return Counter(details), summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=ROOT / "data" / "T1")
    parser.add_argument("--as-of", type=strict_date, default=date(2026,11,30))
    parser.add_argument("--export", type=Path)
    args = parser.parse_args()
    start = perf_counter()
    expected, summary = validate(args.dataset, args.as_of)
    if args.export:
        actual = Counter(map(tuple, read_csv(args.export, ("reader_id","book_code","days_overdue"))))
        require(actual == expected, f"unexpected {list((actual-expected).items())[:3]}, missing {list((expected-actual).items())[:3]}")
        summary["export_matches"] = sum(actual.values())
    summary["validator_seconds"] = round(perf_counter()-start, 4)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
