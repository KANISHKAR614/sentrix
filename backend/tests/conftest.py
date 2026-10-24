import os

# Tests never download or load the 0.9 GB translation model; translation tests inject a fake translator.
os.environ["TRANSLATOR"] = "none"
