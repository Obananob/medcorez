import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useOrganization } from "@/hooks/useOrganization";
import { generateLabReportPDF } from "@/utils/generateLabReportPDF";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, FlaskConical, Download } from "lucide-react";

interface LabRequest {
  id: string;
  test_name: string;
  category: string;
  status?: string;
  findings?: string | null;
  reference_range?: string | null;
  created_at?: string;
  completed_at?: string | null;
  patients?: {
    first_name: string;
    last_name: string;
    medical_record_number: string;
  };
}

interface LabResultModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labRequest: LabRequest | null;
}

export function LabResultModal({ open, onOpenChange, labRequest }: LabResultModalProps) {
  const { user } = useAuth();
  const { organization, settings, contactPhone, logoUrl, brandColor } = useOrganization();
  const queryClient = useQueryClient();
  const [findings, setFindings] = useState("");
  const [referenceRange, setReferenceRange] = useState("");

  const isCompleted = labRequest?.status === "completed";

  // Pre-fill existing findings & reference range when viewing/editing
  useEffect(() => {
    if (open && labRequest) {
      setFindings(labRequest.findings || "");
      setReferenceRange(labRequest.reference_range || "");
    }
  }, [open, labRequest]);

  const saveResultMutation = useMutation({
    mutationFn: async () => {
      if (!labRequest) throw new Error("No lab request selected");

      const { error } = await supabase
        .from("lab_requests")
        .update({
          findings,
          reference_range: referenceRange,
          status: "completed",
          completed_at: new Date().toISOString(),
          completed_by: user?.id,
        })
        .eq("id", labRequest.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lab-requests"] });
      queryClient.invalidateQueries({ queryKey: ["lab-stats"] });
      queryClient.invalidateQueries({ queryKey: ["lab-recent-pending"] });
      queryClient.invalidateQueries({ queryKey: ["visit-lab-requests"] });
      toast.success("Lab result saved successfully");
      onOpenChange(false);
    },
    onError: (error) => {
      toast.error("Failed to save result: " + error.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!findings.trim()) {
      toast.error("Please enter the findings");
      return;
    }
    saveResultMutation.mutate();
  };

  if (!labRequest) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-primary" />
            {isCompleted ? "Lab Test Result" : "Enter Lab Result"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Patient & Test Info */}
          <div className="p-4 rounded-lg bg-muted/50 border space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Patient</span>
              <span className="font-medium">
                {labRequest.patients?.first_name} {labRequest.patients?.last_name}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">MRN</span>
              <span className="font-mono font-medium">{labRequest.patients?.medical_record_number || "N/A"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Test</span>
              <span className="font-medium">{labRequest.test_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Category</span>
              <span className="font-medium">{labRequest.category}</span>
            </div>
          </div>

          {/* Findings */}
          <div className="space-y-2">
            <Label htmlFor="findings">Findings *</Label>
            <Textarea
              id="findings"
              placeholder="Enter test results and observations..."
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              rows={5}
              required
            />
          </div>

          {/* Reference Range */}
          <div className="space-y-2">
            <Label htmlFor="referenceRange">Reference Range</Label>
            <Input
              id="referenceRange"
              placeholder="e.g., 70-100 mg/dL, Negative, 4.5-11.0 x10^9/L"
              value={referenceRange}
              onChange={(e) => setReferenceRange(e.target.value)}
            />
          </div>

          <DialogFooter className="flex-wrap gap-2">
            {isCompleted && (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  generateLabReportPDF({
                    hospitalName: organization?.name || "Hospital",
                    hospitalAddress: organization?.address,
                    hospitalPhone: contactPhone,
                    hospitalLogoUrl: logoUrl,
                    primaryColor: brandColor,
                    licenseNumber: settings.license_number,
                    footerNote: settings.report_footer,
                    patientName: `${labRequest.patients?.first_name || ""} ${labRequest.patients?.last_name || ""}`.trim(),
                    patientMRN: labRequest.patients?.medical_record_number,
                    testName: labRequest.test_name,
                    category: labRequest.category,
                    findings: findings || labRequest.findings || "",
                    referenceRange: referenceRange || labRequest.reference_range,
                    requestedDate: labRequest.created_at || new Date().toISOString(),
                    completedDate: labRequest.completed_at,
                  })
                }
              >
                <Download className="h-4 w-4 mr-2" />
                Download PDF
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button type="submit" disabled={saveResultMutation.isPending}>
              {saveResultMutation.isPending && (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              )}
              {isCompleted ? "Update Result" : "Save & Complete"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
