# nand.sebthe.dev

This repo only publishes https://nand.sebthe.dev. The console, the chip and the games live in **[nothing-but-nand](https://github.com/Rektoooooo/nothing-but-nand)**, and so do issues and pull requests.

After every push to `main` there that passes the tests, it writes the new version into the file `version` here, and `.github/workflows/deploy.yml` puts that version on GitHub Pages. To go back to an older one, revert the commit that changed `version`.
