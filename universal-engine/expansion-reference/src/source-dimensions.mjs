/** Semantic dimensions for persisted checks; changing these requires explicit control review. */
const keys = [
    'currency',
    'sourceCurrency',
    'targetCurrency',
    'unit',
    'metric',
    'itemId',
    'period',
    'processId',
    'sourceSystem',
    'assetId',
    'sourceId',
    'partyRef',
    'providerRef',
    'supplierId',
    'methodRef',
    'jurisdiction',
    'asOf',
    'horizon',
    'reviewDate',
    'targetDate',
    'deadline',
    'effectiveDate',
    'expiryDate',
    'periodStart',
    'periodEnd',
    'observedDate'
];
export function sourceDimensions(record) {
    return Object.fromEntries(keys.filter((key)=>Object.hasOwn(record, key)).map((key)=>[
            key,
            record[key]
        ]));
}
