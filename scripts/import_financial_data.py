
import sys
import json

from pathlib import Path
from decimal import Decimal
from datetime import date, datetime


ROOT = Path(__file__).resolve().parent.parent

SCENARIO_1 = ROOT.parent / "price-change-explainer"

OUTPUT = ROOT / ".data" / "financial_data.json"

sys.path.insert(0, str(SCENARIO_1))


from app.services.data_service import DataService

from app.services.analysis_service import AnalysisService

from app.parsers.sap_parser import load_all_sap_data


def serialize(value):

    if isinstance(value, Decimal):
        return str(value)

    if isinstance(value, (date, datetime)):
        return value.isoformat()

    raise TypeError(
        f"Unsupported type: {type(value).__name__}"
    )


def main():

    print("=" * 65)
    print("SCENARIO 2 - FINANCIAL DATA IMPORT")
    print("=" * 65)

    data = DataService()

    data.load()

    analysis = AnalysisService(data)

    as_of = date(2026, 12, 1)

    products = data.get_products()

    product_results = []

    for product in products:

        product_id = product["product_id"]

        result = analysis.analyse_product(
            product_id,
            as_of
        )

        product_results.append(result)

        print(
            "Imported:",
            product_id,
            result["product_description"]
        )

    sap = load_all_sap_data()

    payload = {

        "schema_version": 1,

        "analysis_date": as_of.isoformat(),

        "imported_at":
            datetime.now().isoformat(),

        "products": product_results,

        "bom": sap["bom"],

        "costed_bom": sap["costed_bom"],

        "price_conditions":
            sap["price_conditions"],

        "exchange_rates":
            sap["exchange_rates"],

        "vendors": sap["vendors"],

        "materials": sap["materials"],
    }

    OUTPUT.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    temporary = OUTPUT.with_suffix(".tmp")

    temporary.write_text(

        json.dumps(
            payload,
            default=serialize,
            ensure_ascii=False,
            indent=2
        ),

        encoding="utf-8"
    )

    temporary.replace(OUTPUT)

    print("\nIMPORT SUMMARY")

    print("Products:", len(product_results))

    print("BOM records:", len(sap["bom"]))

    print(
        "Costed BOM records:",
        len(sap["costed_bom"])
    )

    print(
        "Price conditions:",
        len(sap["price_conditions"])
    )

    print(
        "FX rates:",
        len(sap["exchange_rates"])
    )

    print("Output:", OUTPUT)

    print("\nSUCCESS: Financial import completed.")


if __name__ == "__main__":

    main()
