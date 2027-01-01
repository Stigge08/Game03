# maps/

- `official/` is what everyone plays. It changes only by "Make official" in the editor, on the owner's yes. Never write there from a script or a test.
- What the editor saves lies in `../Game03-maps`, beside the project: the owner's work. Never delete or overwrite it.
- No code, test or rule may know a map by its name. What is special about a map is said in the map (`meta`): [docs/rules/maps.md](../docs/rules/maps.md).
