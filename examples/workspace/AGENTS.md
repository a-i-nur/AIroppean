# Example workspace instructions

This sample workspace shows how AIroppean separates application code from user data. Read [Workspace format](../../docs/workspace-format.md) first if the repository documentation is available.

1. Use `apps/<id>/index.html` and `apps/<id>/manifest.json` for a new app. Use a unique lowercase ID with letters, digits and hyphens.
2. Keep initial data in `data/<id>.json` for a new app. On an existing app, inspect the data shape and preserve the user's data file when updating HTML.
3. Keep the app self-contained and render imported text as text. Use synthetic data when sharing or testing a sample.
4. Open the HTML in a browser and verify the app using a copy of the JSON file.
