const express = require("express");
const { getPods, createPod, updatePod, deletePod } = require("../controllers/podController");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { vehicleDocumentUpload } = require("../utils/multer");

const router = express.Router();
router.use(authMiddleware);

router.get("/", roleMiddleware("super_admin", "admin", "manager", "accountant"), getPods);
router.post(
  "/",
  roleMiddleware("super_admin", "admin", "manager", "accountant"),
  vehicleDocumentUpload.single("receiptFile"),
  createPod,
);
router.put(
  "/:id",
  roleMiddleware("super_admin", "admin", "manager", "accountant"),
  vehicleDocumentUpload.single("receiptFile"),
  updatePod,
);
router.delete("/:id", roleMiddleware("super_admin", "admin", "manager"), deletePod);

module.exports = router;

