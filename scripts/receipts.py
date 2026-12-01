#!/usr/bin/env python3
"""Receipt understanding for Divvy: categories, the Cohere call, and exact-cent reconciliation.

Pure logic (no database access) so it can be unit-tested. The browser runs OCR (Tesseract.js);
only the extracted text, the payer and participant *names* are sent to Cohere.
"""
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
COHERE_URL = 'https://api.cohere.com/v2/chat'
MODELS = ('command-a-plus-05-2026', 'command-a-03-2025')  # newest first; fallback if unavailable
CENT = Decimal('0.01')

# 20 expense categories. The first six are the ones already used by the course dataset.
CATEGORIES = (
    'Groceries', 'Dining', 'Utilities', 'Travel', 'Supplies', 'Other',
    'Coffee & Cafes', 'Alcohol & Bars', 'Rent & Housing', 'Internet & Phone',
    'Transportation', 'Entertainment', 'Shopping', 'Healthcare', 'Fitness',
    'Personal Care', 'Education', 'Subscriptions', 'Gifts & Donations', 'Pets',
)
assert len(CATEGORIES) == 20 and all(len(c) <= 50 for c in CATEGORIES)

MAX_TEXT = 6000


class ReceiptError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def api_key():
    key = os.environ.get('COHERE_API_KEY')
    if key:
        return key.strip()
    path = ROOT / '.env.cohere'
    if path.exists():
        for line in path.read_text().splitlines():
            if line.startswith('COHERE_API_KEY='):
                return line.split('=', 1)[1].strip()
    return None


def layout_hash(text):
    """Stable fingerprint of a receipt's text (whitespace/case-insensitive) for duplicate detection."""
    normalised = re.sub(r'\s+', ' ', text or '').strip().lower()
    return hashlib.sha256(normalised.encode()).hexdigest()


def cents(value):
    return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)


# ---------------------------------------------------------------------- Cohere

def response_schema(member_ids):
    return {
        'type': 'object',
        'required': ['merchant', 'total', 'category', 'items', 'notes'],
        'properties': {
            'merchant': {'type': 'string'},
            'date': {'type': 'string', 'description': 'Purchase date as YYYY-MM-DD, or empty if not printed'},
            'total': {'type': 'number', 'description': 'Grand total actually paid, including tax and tip'},
            'category': {'type': 'string', 'enum': list(CATEGORIES)},
            'items': {
                'type': 'array',
                'items': {
                    'type': 'object',
                    'required': ['name', 'quantity', 'unit_price', 'assigned_to'],
                    'properties': {
                        'name': {'type': 'string'},
                        'quantity': {'type': 'integer'},
                        'unit_price': {'type': 'number'},
                        'category': {'type': 'string', 'enum': list(CATEGORIES)},
                        'assigned_to': {'type': 'array', 'items': {'type': 'integer', 'enum': member_ids}},
                    },
                },
            },
            'notes': {'type': 'string', 'description': 'One short sentence explaining the category and split'},
        },
    }


SYSTEM_PROMPT = """You read OCR text from a shopping or restaurant bill and prepare it for splitting between friends.
Rules:
- The OCR text may contain recognition errors; infer the intended words and numbers sensibly.
- "total" is the final amount paid (after tax, tip, discounts). Never invent a total that is not supported by the text.
- List purchased line items with quantity and UNIT price. Do not list subtotal, tax, tip, change, card or payment lines as items.
- Choose the single best "category" for the whole bill from the allowed list, and a category per item.
- assigned_to: the participant ids who share that item. Use the hints in the request (e.g. who ordered what).
  If there is no hint, assign the item to ALL participants.
- Only use participant ids from the list provided. Reply with JSON only."""


def build_messages(text, payer, participants, hints=''):
    people = '\n'.join(f'- id {p["id"]}: {p["name"]}' for p in participants)
    user = (
        f'Paid by: {payer["name"]} (id {payer["id"]})\n'
        f'Split between these participants:\n{people}\n'
        + (f'Hints from the user: {hints.strip()[:500]}\n' if hints and hints.strip() else '')
        + f'\nOCR text of the bill:\n"""\n{text[:MAX_TEXT]}\n"""'
    )
    return [{'role': 'system', 'content': SYSTEM_PROMPT}, {'role': 'user', 'content': user}]


def extract_json(text, required='total'):
    """Parse the model's JSON answer. Some models prefix it with prose despite the JSON response format,
    so fall back to the last complete JSON object in the text that looks like a receipt."""
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    decoder, found = json.JSONDecoder(), None
    for i, ch in enumerate(text):
        if ch == '{':
            try:
                obj, _ = decoder.raw_decode(text, i)
            except json.JSONDecodeError:
                continue
            if isinstance(obj, dict) and required in obj:
                found = obj
    if found is None:
        raise json.JSONDecodeError('no receipt JSON object in model output', text[:50], 0)
    return found


def call_cohere(messages, schema, key, timeout=45, required='total'):
    last_error = None
    for model in MODELS:
        body = {
            'model': model,
            'temperature': 0,
            'messages': messages,
            'response_format': {'type': 'json_object', 'json_schema': schema},
        }
        if model.startswith('command-a-plus'):
            body['thinking'] = {'type': 'disabled'}  # faster; structured extraction doesn't need it
        request = urllib.request.Request(
            COHERE_URL,
            data=json.dumps(body).encode(),
            headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json', 'Accept': 'application/json'},
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                data = json.load(response)
            texts = [c.get('text', '') for c in data.get('message', {}).get('content', []) if c.get('type') == 'text']
            return extract_json(texts[0], required), model
        except urllib.error.HTTPError as error:
            last_error = error
            print(f'[cohere] {model} HTTP {error.code}; trying fallback', file=sys.stderr, flush=True)
            if error.code in (401, 403):
                raise ReceiptError('The Cohere API key was rejected. Check .env.cohere.', 502)
            if error.code == 429:
                raise ReceiptError('Cohere rate limit reached. Wait a moment and try again.', 503)
            continue  # model unavailable or bad request for this model: try the fallback
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, IndexError, KeyError) as error:
            last_error = error
            print(f'[cohere] {model} {type(error).__name__}; trying fallback', file=sys.stderr, flush=True)
            continue
    raise ReceiptError(f'Could not analyse the receipt with Cohere ({type(last_error).__name__}). '
                       'You can still enter the expense manually.', 502)


# ---------------------------------------------------------------------- reconciliation

def split_cents(total, user_ids, weights=None):
    """Split a Decimal amount across users exactly (largest-remainder), optionally weighted."""
    ids = sorted(user_ids)
    units = int((total / CENT).to_integral_value())
    if weights and sum(weights.get(i, 0) for i in ids) > 0:
        w = [Decimal(weights.get(i, 0)) for i in ids]
        raw = [Decimal(units) * x / sum(w) for x in w]
    else:
        raw = [Decimal(units) / len(ids)] * len(ids)
    base = [int(r) for r in raw]
    order = sorted(range(len(ids)), key=lambda k: (-(raw[k] - base[k]), k))
    for k in order[: units - sum(base)]:
        base[k] += 1
    return {i: Decimal(b) * CENT for i, b in zip(ids, base) if b > 0}


def reconcile(ai, participants, fallback_total=None):
    """Turn a model answer into items/assignments/splits that add up to the exact cent.

    Guarantees (matching the dataset's integrity checks):
      * every item total == sum of its assignments
      * sum of item totals == expense total
      * each person's split == sum of their item assignments
    """
    ids = [p['id'] for p in participants]
    allowed = set(ids)

    def money(value):
        try:
            amount = cents(value)
            return amount if amount > 0 else None
        except Exception:
            return None

    items = []
    for raw in (ai.get('items') or [])[:60]:
        name = str(raw.get('name') or '').strip()[:100]
        price = money(raw.get('unit_price'))
        try:
            qty = int(raw.get('quantity') or 1)
        except (TypeError, ValueError):
            qty = 1
        if not name or not price or not 1 <= qty <= 1000:
            continue
        who = [i for i in (raw.get('assigned_to') or []) if isinstance(i, int) and i in allowed] or ids
        category = raw.get('category') if raw.get('category') in CATEGORIES else None
        items.append({'name': name, 'quantity': qty, 'unit_price': price, 'category': category,
                      'assigned_to': sorted(set(who))})

    items_sum = sum((i['quantity'] * i['unit_price'] for i in items), Decimal('0'))
    total = money(ai.get('total')) or money(fallback_total) or (items_sum if items_sum > 0 else None)
    if not total:
        raise ReceiptError('No total could be found on this bill. Enter the amount manually.', 422)

    category = ai.get('category') if ai.get('category') in CATEGORIES else 'Other'
    adjusted = False
    if not items or items_sum > total:
        # Discounts or unreadable lines: keep one honest line for the whole bill.
        items = [{'name': 'Bill total', 'quantity': 1, 'unit_price': total, 'category': category, 'assigned_to': ids}]
        adjusted = bool(items_sum)
    elif items_sum < total:
        items.append({'name': 'Tax, tip & fees', 'quantity': 1, 'unit_price': total - items_sum,
                      'category': category, 'assigned_to': ids, 'proportional': True})

    # Assign each item's cost to its people; tax/tip is shared in proportion to what each person ordered.
    subtotal_by_user = {}
    for item in items:
        line = item['quantity'] * item['unit_price']
        weights = subtotal_by_user if item.get('proportional') else None
        item['assignments'] = split_cents(line, item['assigned_to'], weights)
        if not item.get('proportional'):
            for uid, amount in item['assignments'].items():
                subtotal_by_user[uid] = subtotal_by_user.get(uid, Decimal('0')) + amount

    splits = {}
    for item in items:
        for uid, amount in item['assignments'].items():
            splits[uid] = splits.get(uid, Decimal('0')) + amount

    assert sum(splits.values()) == total
    date = ai.get('date') if isinstance(ai.get('date'), str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', ai.get('date') or '') else ''
    return {
        'merchant': str(ai.get('merchant') or '').strip()[:100],
        'date': date,
        'total': f'{total:.2f}',
        'category': category,
        'notes': str(ai.get('notes') or '').strip()[:300],
        'adjusted_items': adjusted,
        'items': [
            {
                'name': i['name'],
                'quantity': i['quantity'],
                'unit_price': f"{i['unit_price']:.2f}",
                'category': i['category'] or category,
                'assignments': [{'user_id': u, 'amount': f'{a:.2f}'} for u, a in sorted(i['assignments'].items())],
            }
            for i in items
        ],
        'splits': [{'user_id': u, 'amount': f'{a:.2f}'} for u, a in sorted(splits.items())],
    }
