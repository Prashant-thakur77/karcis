/** OpenAPI 3.1 description of the public KARCIS API (read routes and the demo payment routes). */
const ok = (description: string) => ({ '200': { description, content: { 'application/json': { schema: { type: 'object' } } } } });
const hash = { name: 'hash', in: 'path', required: true, schema: { type: 'string', pattern: '^0x[0-9a-f]{64}$' } };
const att = { name: 'id', in: 'path', required: true, schema: { type: 'string', enum: ['attendant-a', 'attendant-b', 'attendant-c'] } };

export const OPENAPI = {
  openapi: '3.1.0',
  info: {
    title: 'KARCIS API',
    version: '0.13.0',
    summary: 'Street-parking payments split between attendant, supervisor and city inside one Fiber payment.',
    description:
      'Every balance is read from the Fiber nodes (fnn v0.10.1, CKB testnet). The tIDR token, top-ups and the bank transfer after a cash-out are mocked. Write routes drive the shared public demo and are rate-limited.',
    license: { name: 'MIT' },
  },
  servers: [{ url: 'https://karcis.prashantthakur.dev' }],
  externalDocs: { description: 'Source and docs', url: 'https://github.com/Prashant-thakur77/karcis' },
  paths: {
    '/api/v1/selfcheck': { get: { summary: 'Re-test the main claims live against the nodes, the chain and the receipts', responses: ok('Checks with pass, warn or fail and how each was made') } },
    '/api/v1/split': {
      get: {
        summary: 'Plan a split between 2 and 8 parties on one Fiber route',
        parameters: [
          { name: 'price', in: 'query', required: true, schema: { type: 'integer', minimum: 1 } },
          { name: 'parties', in: 'query', required: true, schema: { type: 'string', example: 'supervisor:10,city:50,attendant:40' }, description: 'name:percent in route order, recipient last' },
        ],
        responses: { ...ok('Fee rates, fees, exactness, nearest exact prices and RPC params'), '400': { description: 'Bad split' } },
      },
    },
    '/api/health': { get: { summary: 'Liveness', responses: ok('ok and server time') } },
    '/api/config': { get: { summary: 'Points, tariffs, current split, nodes and what is live or mocked', responses: ok('Configuration') } },
    '/api/results': { get: { summary: 'Every measured number behind the docs (measure/results.json)', responses: ok('Measured results') } },
    '/api/receipts': {
      get: {
        summary: 'Latest public receipts',
        parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 500 } }, { name: 'attendant', in: 'query', schema: { type: 'string' } }],
        responses: ok('Receipts and node directory'),
      },
    },
    '/api/receipts/{hash}': { get: { summary: 'One receipt, hop by hop', parameters: [hash], responses: ok('Receipt') } },
    '/api/payments/{hash}': { get: { summary: 'Reconcile one payment against the nodes', parameters: [hash], responses: ok('Payment state') } },
    '/api/scan': {
      post: {
        summary: 'Scan a parking point: creates the attendant invoice and the fee budget',
        requestBody: { content: { 'application/json': { schema: { type: 'object', required: ['pointId', 'vehicleClass'], properties: { pointId: { type: 'string', example: 'SBY-TJN-01' }, vehicleClass: { type: 'string', enum: ['motorbike', 'car'] } } } } } },
        responses: ok('Payment hash, invoice, tariff and split'),
      },
    },
    '/api/pay': {
      post: {
        summary: 'Pay a scanned ticket from a hosted demo motorist node (send_payment with max_fee_amount)',
        requestBody: { content: { 'application/json': { schema: { type: 'object', required: ['paymentHash', 'persona'], properties: { paymentHash: { type: 'string' }, persona: { type: 'string', enum: ['motorist-1', 'motorist-2'] } } } } } },
        responses: ok('Status, timing and what each node gained or lost'),
      },
    },
    '/api/attendant/{id}': { get: { summary: 'Attendant view: balance, today, cash-out room', parameters: [att], responses: ok('Attendant') } },
    '/api/attendant/{id}/statement': { get: { summary: '30-day income statement with SHA-256 digest', parameters: [att], responses: ok('Statement') } },
    '/api/attendant/{id}/statement.csv': { get: { summary: 'The statement as CSV, checkable on /verify', parameters: [att], responses: { '200': { description: 'CSV', content: { 'text/csv': {} } } } } },
    '/api/supervisor': { get: { summary: 'Supervisor view', responses: ok('Supervisor') } },
    '/api/city': { get: { summary: 'City view: split, history, per-point takings, liquidity', responses: ok('City') } },
    '/api/city/audit.csv': {
      get: {
        summary: 'Audit ledger: paid and failed payments, cash-outs, redemptions, refunds, regulation changes and disputes, with WIB and UTC times',
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' }, description: 'First WIB day, inclusive' },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Last WIB day, inclusive' },
        ],
        responses: { '200': { description: 'CSV', content: { 'text/csv': {} } } },
      },
    },
    '/api/city/daily.csv': { get: { summary: 'Paid takings per WIB day and point, same from/to range', responses: { '200': { description: 'CSV', content: { 'text/csv': {} } } } } },
    '/api/disputes': {
      get: { summary: "The city's queue of motorist reports", responses: ok('Disputes with their receipts') },
      post: {
        summary: 'Report a problem with a paid payment (one report per payment)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['paymentHash', 'reason'],
                properties: {
                  paymentHash: { type: 'string' },
                  reason: { type: 'string', enum: ['not_recognised', 'charged_twice', 'wrong_point', 'attendant_asked_cash', 'other'] },
                  note: { type: 'string', maxLength: 300 },
                },
              },
            },
          },
        },
        responses: ok('The dispute'),
      },
    },
    '/api/motorist/{id}/topup': {
      post: {
        summary: 'Record a simulated QRIS top-up (Rp20.000, Rp50.000 or Rp100.000). No provider is connected and no money moves',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', enum: ['motorist-1', 'motorist-2'] } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['amount'], properties: { amount: { type: 'integer', enum: [20000, 50000, 100000] } } } } } },
        responses: { '200': { description: 'The recorded top-up, status simulated' }, '400': { description: 'Another amount or an unknown wallet' } },
      },
    },
    '/api/operator/advance': {
      post: {
        summary: 'The hub advances float to the supervisor over their channel (fee 0), so the return route can carry cash-outs and refunds',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['amount'], properties: { amount: { type: 'integer', minimum: 1, maximum: 500000 } } } } } },
        responses: { '200': { description: 'Fiber status and the return room after the advance' } },
      },
    },
    '/api/disputes/{id}/reply': {
      post: {
        summary: "The attendant's answer to a report, once, while it is open",
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { type: 'object', required: ['attendant', 'reply'], properties: { attendant: { type: 'string' }, reply: { type: 'string', minLength: 2, maxLength: 300 } } } } },
        },
        responses: { '200': { description: 'The report with the answer' }, '403': { description: 'The report is about another attendant' }, '409': { description: 'Already answered or already decided' } },
      },
    },
    '/api/disputes/{id}/resolve': {
      post: {
        summary: 'Refund (each share back to the hub over Fiber at fee 0; the bank leg is mocked) or reject',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['action'], properties: { action: { type: 'string', enum: ['refund', 'reject'] } } } } } },
        responses: ok('The dispute after the decision'),
      },
    },
    '/api/operator': { get: { summary: 'Nodes and route liquidity', responses: ok('Operator') } },
    '/api/liquidity': { get: { summary: 'Forward channels on the route with balances', responses: ok('Liquidity') } },
    '/api/agents': { get: { summary: 'Fleet and keeper agents', responses: ok('Agents') } },
    '/api/events': { get: { summary: 'Server-sent events: payments, split changes, cash-outs', responses: { '200': { description: 'text/event-stream', content: { 'text/event-stream': {} } } } } },
  },
};
