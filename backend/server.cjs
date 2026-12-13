const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const { createApp } = require("./app.cjs");

const PORT = Number(process.env.PORT) || 3001;
const app = createApp();

app.listen(PORT, () => {
  console.log(`MediClaim API Bridge running on http://localhost:${PORT}`);
});
