.PHONY: publish-minor
publish-minor:
	npm version minor
	npm publish
