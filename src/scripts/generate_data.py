"""Generate reproducible synthetic lending data and independent expected metrics."""
import csv
import json
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from random import Random
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[2]
AS_OF = date(2026, 11, 30)
SEED = 808
rng = Random(SEED)


def write(folder, name, header, rows):
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / name).open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def generate(folder):
    books = [(f"B{i:04}", f"Учебное издание {(i-1)//2+1:03}", f"Учебный автор {(i-1)//12+1:02}",
              2000+(i-1)//2%25, f"00{(i-1)//2%9}") for i in range(1, 241)]
    readers = [(f"R{i:04}", f"Учебный читатель {i:03}", f"Группа {(i-1)//15+1:02}") for i in range(1, 151)]
    loans = []
    for round_no, origin in enumerate([date(2026, 9, 1), date(2026, 11, 8)]):
        for i, book in enumerate(books):
            start = origin + timedelta(days=i%10)
            due = start + timedelta(days=14)
            offset = rng.choice([-5,0,0,2,5,9])
            back = due + timedelta(days=offset)
            if round_no and (i%4 == 0 or back > AS_OF):
                back = None
            loans.append((f"L{len(loans)+1:05}", readers[rng.randrange(len(readers))][0], book[0], start, due, back))
    write(folder, "books.csv", ("book_code","title","author","year","udk"), books)
    write(folder, "readers.csv", ("reader_id","fio","group"), readers)
    write(folder, "loans.csv", ("loan_id","reader_id","book_code","issue_date","due_date","return_date"), loans)
    golden = ROOT / "data" / "golden"
    reader_metrics = defaultdict(lambda:[0,0,0])
    active = 0
    active_late = 0
    durations = []
    details = []
    for _, reader, book, _, due, back in loans:
        days = max(0, ((back or AS_OF)-due).days)
        active += back is None
        active_late += back is None and days > 0
        row = reader_metrics[reader]
        row[0] += 1
        if days > 0:
            row[1] += 1
            row[2] += days
            durations.append(days)
            details.append((reader,book,days))
    write(golden, "overdue.csv", ("reader_id","loans_total","overdue_cnt","overdue_days_sum"),
          ((reader,*reader_metrics[reader]) for reader,_,_ in readers))
    write(golden, "overdue-detail.csv", ("reader_id","book_code","days_overdue"), sorted(details))
    (golden / "metrics.json").write_text(json.dumps(dict(seed=SEED, as_of=AS_OF.isoformat(),
        loans=len(loans), active=active, active_overdue=active_late,
        active_overdue_share=100*active_late/active, overdue_total=len(details),
        average_days=mean(durations), median_days=median(durations)), indent=2)+"\n",encoding="utf-8")


if __name__ == "__main__":
    generate(ROOT / "data" / "T1")
