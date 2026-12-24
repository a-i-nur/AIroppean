# AIroppean

AIroppean is a project for running and organizing personal HTML apps built with your AI agent. The planned desktop client will open apps from a local workspace. The current repository serves the static project site at [airoppean.com](https://airoppean.com/). Follow the [MVP issues](https://github.com/a-i-nur/AIroppean/issues) for the status of the desktop client and web demo.

## Run the site locally

Install Git and Docker with the Compose plugin. The local site uses port 8081.

```sh
git clone https://github.com/a-i-nur/AIroppean.git
cd AIroppean
docker compose up --build --detach
```

Open [http://127.0.0.1:8081/](http://127.0.0.1:8081/) or verify the response with curl:

```sh
curl --fail --silent --show-error --retry 8 --retry-all-errors \
  --retry-delay 1 http://127.0.0.1:8081/ | cmp index.html -
```

Stop the local site when you finish:

```sh
docker compose down
```

## Contribute

Pick a [GitHub issue](https://github.com/a-i-nur/AIroppean/issues), create a short-lived branch from `main`, and open a pull request with a summary and your verification steps. GitHub Actions builds the Docker image and checks the HTTP response on pull requests. A merge to `main` triggers the same check and, if it passes, deploys to the public site.

Agent instructions are in [AGENTS.md](AGENTS.md). Follow [SECURITY.md](SECURITY.md) for sensitive reports.

## License

The project is licensed under the [Apache License 2.0](LICENSE).
