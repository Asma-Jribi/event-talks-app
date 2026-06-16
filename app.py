import time
import logging
import requests
import xml.etree.ElementTree as ET
import uuid
from flask import Flask, jsonify, render_template, request
from bs4 import BeautifulSoup

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)

# Constants
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_EXPIRY = 600  # 10 minutes in seconds

# Simple In-Memory Cache
_cache = {
    "data": None,
    "last_updated": 0
}

def clean_html_content(html_str):
    """
    Cleans up HTML snippet for rendering in our template safely.
    It ensures target='_blank' is added to links.
    """
    if not html_str:
        return ""
    soup = BeautifulSoup(html_str, 'html.parser')
    for a in soup.find_all('a'):
        a['target'] = '_blank'
        a['rel'] = 'noopener noreferrer'
    return str(soup)

def parse_feed_xml(xml_content):
    """
    Parses the Atom XML feed from GCP.
    Breaks down daily entry items into sub-items based on <h3> headers inside the content.
    """
    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError as e:
        logger.error(f"Failed to parse XML: {e}")
        return []

    # Atom namespace
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    items = []

    # Find all atom:entry nodes
    entries = root.findall('atom:entry', ns)
    for entry in entries:
        # Date of the release note group (typically from title, e.g., "June 15, 2026")
        date_str = entry.find('atom:title', ns).text if entry.find('atom:title', ns) is not None else "Unknown Date"
        
        # Link to the anchor
        link_el = entry.find('atom:link', ns)
        link = ""
        if link_el is not None:
            link = link_el.attrib.get('href', '')
            
        content_el = entry.find('atom:content', ns)
        content_html = content_el.text if content_el is not None else ""
        
        if not content_html.strip():
            continue

        # Use BS4 to parse and segment the HTML by <h3> headers
        soup = BeautifulSoup(content_html, 'html.parser')
        
        # We will parse children and group them by h3 headers
        current_type = None
        current_elements = []
        
        def save_current_item(item_type, item_elements):
            if not item_elements:
                return
            
            # Construct html string
            html_snippet = "".join(str(el) for el in item_elements).strip()
            
            # Text extraction for clean tweet preview
            temp_soup = BeautifulSoup(html_snippet, 'html.parser')
            clean_text = temp_soup.get_text().strip()
            # Clean up double linebreaks / excessive spacing
            clean_text = " ".join(clean_text.split())
            
            items.append({
                "id": str(uuid.uuid4()),
                "date": date_str,
                "link": link,
                "type": item_type or "Update",
                "content_html": clean_html_content(html_snippet),
                "text_summary": clean_text
            })

        for child in soup.contents:
            if child.name == 'h3':
                # Save previous group if it exists
                if current_elements or current_type:
                    save_current_item(current_type, current_elements)
                current_type = child.get_text().strip()
                current_elements = []
            else:
                # Accumulate contents
                # Note: NavigableString or Comment needs to be converted properly, check if it's empty
                if str(child).strip():
                    current_elements.append(child)
                    
        # Save the final group
        if current_elements or current_type:
            save_current_item(current_type, current_elements)

    return items

def get_release_notes(force_refresh=False):
    """
    Gets release notes, either from cache or by fetching the live feed.
    """
    now = time.time()
    
    # Check if cache is valid
    if not force_refresh and _cache["data"] is not None and (now - _cache["last_updated"]) < CACHE_EXPIRY:
        logger.info("Returning release notes from cache.")
        return _cache["data"], False

    logger.info("Fetching fresh release notes from GCP feed.")
    try:
        response = requests.get(FEED_URL, timeout=10)
        response.raise_for_status()
        items = parse_feed_xml(response.text)
        
        if items:
            _cache["data"] = items
            _cache["last_updated"] = now
            return items, True
        else:
            # Fallback to cache if feed was empty/corrupt
            if _cache["data"] is not None:
                logger.warning("Feed returned no items, falling back to cache.")
                return _cache["data"], False
            return [], False
            
    except Exception as e:
        logger.error(f"Error fetching release notes: {e}")
        # Fallback to cache if available
        if _cache["data"] is not None:
            logger.warning("Error fetching feed, falling back to cache.")
            return _cache["data"], False
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def api_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        items, fetched_fresh = get_release_notes(force_refresh)
        return jsonify({
            "success": True,
            "count": len(items),
            "fetched_fresh": fetched_fresh,
            "last_updated": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(_cache["last_updated"])),
            "items": items
        })
    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
