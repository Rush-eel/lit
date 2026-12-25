from app import config


def test_dotenv_strips_matching_quotes(tmp_path, monkeypatch):
    (tmp_path / ".env").write_text(
        "# comment\n"
        "LIT_A=\"double quoted\"\n"
        "LIT_B='single quoted'\n"
        "LIT_C=plain\n"
        "LIT_D=\"mismatched'\n"
        "LIT_E=a=b\n"
        "LIT_F=\"\"\n"
    )
    monkeypatch.setattr(config, "SERVER_DIR", tmp_path)
    for k in "ABCDEF":
        monkeypatch.delenv(f"LIT_{k}", raising=False)
    config._load_dotenv()
    import os

    got = {k: os.environ.pop(f"LIT_{k}") for k in "ABCDEF"}
    assert got == {"A": "double quoted", "B": "single quoted", "C": "plain",
                   "D": "\"mismatched'", "E": "a=b", "F": ""}
