"""Rebuild the Belgian French IKEA article index from its published sitemaps."""
import json
import re
import time
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser
from xml.etree.ElementTree import iterparse

ORIGIN = 'https://www.ikea.com'
AGENT = 'AtelierPlan/7.12 (catalogue prive sur demande)'
TARGET = Path(__file__).resolve().parents[1] / 'atelier/ikea-index.json'


def request(path):
    return urlopen(Request(ORIGIN + path, headers={'User-Agent': AGENT}), timeout=45)


def product_rows(path):
    with request(path) as response:
        for _, node in iterparse(response, events=('end',)):
            if not node.tag.endswith('}url'):
                continue
            url = node.findtext('{*}loc', '')
            match = re.fullmatch(ORIGIN + r'/be/fr/p/([\w%-]+)-(s?\d{8})/', url)
            if match:
                slug, sku = match.groups()
                image = node.findtext('{*}image/{*}loc', '')
                photo = re.fullmatch(ORIGIN + r'/be/fr/images/products/([\w%-]+\.jpg)', image)
                yield url, [sku, slug, photo[1] if photo else '']
            node.clear()


def main():
    robots = RobotFileParser()
    with request('/robots.txt') as response:
        robots.parse(response.read().decode().splitlines())
    with request('/sitemaps/sitemap.xml') as response:
        index = response.read().decode()
    paths = sorted(set(re.findall(r'<loc>https://www\.ikea\.com(/sitemaps/prod-fr-BE_[0-9]+\.xml)</loc>', index)))
    if not paths:
        raise ValueError('Aucun plan produits IKEA Belgique en français.')
    rows = {}
    for path in paths:
        if not robots.can_fetch(AGENT, ORIGIN + path):
            raise ValueError(f'Lecture indisponible pour {path}.')
        count = len(rows)
        for link, row in product_rows(path):
            if robots.can_fetch(AGENT, link):
                rows[row[0]] = row
        print(f'{path} · {len(rows) - count} références nouvelles')
        time.sleep(1.1)
    if not rows:
        raise ValueError('Le catalogue reçu est vide.')
    tmp = TARGET.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(list(rows.values()), ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    tmp.replace(TARGET)
    print(f'{len(rows)} références uniques')


if __name__ == '__main__':
    main()
