const mongoose = require("mongoose");

const podSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Trip",
      default: null,
    },
    tripNumber: {
      type: String,
      trim: true,
      default: "",
    },
    vehicleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vehicle",
      default: null,
    },
    vehicleNumber: {
      type: String,
      trim: true,
      uppercase: true,
      default: "",
    },
    partyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      default: null,
    },
    partyName: {
      type: String,
      trim: true,
      default: "",
    },
    fromLocation: {
      type: String,
      trim: true,
      default: "",
    },
    toLocation: {
      type: String,
      trim: true,
      default: "",
    },
    deliveryDate: {
      type: Date,
      default: null,
    },
    podDate: {
      type: Date,
      default: null,
    },
    podStatus: {
      type: String,
      enum: ["pending", "received", "verified"],
      default: "received",
    },
    receiptUrl: {
      type: String,
      trim: true,
      default: "",
    },
    remarks: {
      type: String,
      trim: true,
      default: "",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

podSchema.index({ companyId: 1, createdAt: -1 });
podSchema.index({ companyId: 1, tripId: 1 });

module.exports = mongoose.model("Pod", podSchema);

