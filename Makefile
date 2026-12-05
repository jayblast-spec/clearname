.PHONY: test fmt web
test:
	cd contracts && forge test -vv
fmt:
	cd contracts && forge fmt
web:
	python3 -m http.server 8080 --directory web
