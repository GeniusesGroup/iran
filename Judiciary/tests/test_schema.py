"""Check valid and invalid worksheet formats without private data."""
import json
from copy import deepcopy
from pathlib import Path
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]

def load(name):
    return json.loads((ROOT/name).read_text(encoding='utf8'))

def test_schema():
    schema = load('case.schema.json')
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    civil = load('blank.json')
    validator.validate(civil)
    legacy = deepcopy(civil)
    for field in ('formType','province','county','stage'):
        del legacy[field]
    for row in legacy['people'] + legacy['claims']:
        del row['id']
    validator.validate(legacy)
    criminal = deepcopy(civil)
    criminal['formType'] = 'شکواییه'
    assert not validator.is_valid(criminal)
    for party, role in zip(criminal['people'], ('شاکی','مشتکی‌عنه')):
        party['role'] = role
    validator.validate(criminal)
    for change in ({'stage':'تجدیدنظر'}, {'formType':'دادخواست'}, {'province':10},
                   {'claims':[dict(criminal['claims'][0], amount='1')]},
                   {'claims':[dict(criminal['claims'][0], property='1')]},
                   {'docs':[dict(criminal['docs'][0], files=['f1','f1'])]},
                   {'people':[dict(criminal['people'][0], kind='org', family='نمونه')]},
                   {'contacts':[]}, {'history':[]}):
        assert not validator.is_valid(criminal | change), change
    assert {'واخواهی','تجدیدنظرخواهی'} <= set(load('claims.json'))
    print('JSON Schema OK')

if __name__ == '__main__':
    test_schema()
