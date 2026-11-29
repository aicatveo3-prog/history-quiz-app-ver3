"""One-click runner for Stage 1 pipeline: verify answers -> extract 21 exams -> build web bundles -> audit."""
from __future__ import annotations

import audit_dataset
import build_web_data
import extract_exams
import parse_answers


def main() -> None:
    print("Step 1/4: Verifying answer keys...")
    parse_answers.main()
    print("\nStep 2/4: Extracting all exams into JSON DB & WebP assets...")
    extract_exams.main()
    print("\nStep 3/4: Building lazy-load web data bundles...")
    build_web_data.build_bundles()
    print("\nStep 4/4: Auditing extracted dataset...")
    audit_dataset.main()


if __name__ == "__main__":
    main()
