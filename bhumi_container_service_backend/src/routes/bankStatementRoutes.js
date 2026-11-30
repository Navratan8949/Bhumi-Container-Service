const express = require("express");
const { getTripWiseBankStatement } = require("../controllers/bankStatementController");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");

const router = express.Router();
router.use(authMiddleware);

router.get("/", roleMiddleware("super_admin", "admin"), getTripWiseBankStatement);

module.exports = router;

