import { Trip } from "@/types/chapter";
import rawData from "./trip-tokyo-7.json";

export const sampleTrip: Trip = {
  title: rawData.tripSummary.title,
  description: rawData.tripSummary.description,
  chapters: rawData.chapters as Trip["chapters"],
};
