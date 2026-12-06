"""Render page 1 of each résumé PDF into the image shown on the desk monitor.

Run from the frontend folder:  python scripts/resume_to_image.py
Needs:  pip install pymupdf
"""
import pymupdf

RESUMES = {
    "public/Ritesh_Kumar_Resume_SDE.pdf": "public/images/resume-sde.png",
    "public/Ritesh_Kumar_Resume_ML.pdf": "public/images/resume-ml.png",
}
WIDTH = 1654  # px, about 200 dpi for an A4 page

for pdf, png in RESUMES.items():
    page = pymupdf.open(pdf)[0]
    zoom = WIDTH / page.rect.width
    page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom)).save(png)
    print(f"Saved {png}")
