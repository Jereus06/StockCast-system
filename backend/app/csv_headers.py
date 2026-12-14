"""Readable column headings for exported CSV files."""

CSV_HEADER_LABELS = {
    # Sales
    "id": "Record ID",
    "sku": "SKU",
    "sale_date": "Sale Date",
    "quantity": "Quantity Sold",
    "selling_price": "Selling Price",
    "sales_amount": "Sales Amount",
    "source": "Record Source",
    "data_origin": "Data Origin",
    "source_record_key": "Source Record Key",

    # Stock movements
    "movement_date": "Movement Date",
    "movement_type": "Movement Type",
    "quantity_delta": "Stock Change",
    "balance_after": "Stock Balance After Movement",
    "note": "Notes",
    "purchase_unit_cost": "Purchase Cost per Unit",
    "purchase_amount": "Total Purchase Cost",

    # Data-quality review history
    "classification_date": "Reviewed Date",
    "previous_classification": "Previous Classification",
    "classification": "Current Classification",
    "previous_note": "Previous Notes",
    "action": "Action",
    "changed_at": "Changed At",
    "changed_by": "Changed By User ID",

    # Client questionnaire
    "submission_id": "Submission ID",
    "questionnaire_version": "Questionnaire Version",
    "submitted_at": "Submitted At (UTC)",
    "business_id": "Business ID",
    "user_id": "User ID",
    "participant_role": "Participant Role",
    "characteristic_id": "Characteristic ID",
    "item_id": "Question ID",
    "item_text": "Question Text",
    "response_status": "Response Status",
    "rating": "Rating (1 to 5)",
}


def readable_csv_headers(columns: list[str]) -> list[str]:
    return [
        CSV_HEADER_LABELS.get(column, column)
        for column in columns
    ]