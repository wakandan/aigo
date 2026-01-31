.PHONY: publish-minor publish-patch
publish-minor:
	npm version minor
	npm publish

publish-patch:
	npm version patch
	npm publish
