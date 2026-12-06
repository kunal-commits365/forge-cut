# ADR-005: Stock B-roll providers

Accepted 2026-12-04. Revised 2026-12-07.

ForgeCut originally selected Pexels for transcript-matched stock video. Pexels key issuance is paused, which blocks new installations from configuring that provider. Pixabay is now the primary source. Pexels remains available to installations with an existing key and can be configured again when issuance resumes.

The API server calls the Pixabay video endpoint with PIXABAY_API_KEY in the key query parameter. Search falls back to Pexels when Pixabay is unconfigured or fails and PEXELS_API_KEY is configured. A successful empty search returns an empty result list. Each selection records its provider and numeric ID. Imports always resolve through that provider, so identical IDs on the two services refer to distinct project assets. Existing Pexels project assets retain their original identity.

Both providers use the same project ingest, proxy and INSERT_BROLL flow. [Pixabay video API documentation](https://pixabay.com/api/docs/#api_search_videos)
