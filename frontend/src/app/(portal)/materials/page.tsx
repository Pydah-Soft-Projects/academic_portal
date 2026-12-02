import { MaterialsView } from "@/features/materials/MaterialsView";

export const metadata = {
  title: "Study Materials | Academic Portal",
  description: "Upload and manage subject and class materials stored in S3.",
};

export default function MaterialsPage() {
  return <MaterialsView />;
}
