(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('start-create').click();
  await wait(25000);
  return { size: document.getElementById('meta-size').textContent, world: document.getElementById('meta-world').textContent };
})()
