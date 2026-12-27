.PHONY: build test lint fmt vuln check generate

build:
	GOWORK=off go build -o bin/meridiand ./cmd/meridiand

test:
	GOWORK=off go test -race ./...

lint:
	GOWORK=off golangci-lint run ./...

fmt:
	golangci-lint fmt ./...

vuln:
	GOWORK=off go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...

# Everything CI runs for the backend. Run `make generate` first.
check: build test lint vuln
	../scripts/check-tracked-files.sh
	GOWORK=off go mod tidy -diff
	GOWORK=off go vet ./...

generate:
	cd ../proto && buf generate
