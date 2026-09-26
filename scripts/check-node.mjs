const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(
    `This app needs Node >= 22.13.0 (vinext uses node:fs/promises glob). Current: ${process.version}\n` +
      'If you use nvm in WSL: nvm install && nvm use',
  );
  process.exit(1);
}
