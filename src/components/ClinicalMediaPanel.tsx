import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Camera, Video, Upload, Trash2, Loader2, ImageIcon, Film } from "lucide-react";
import { toast } from "sonner";

export interface ClinicalMediaItem {
  id: string;
  media_type: "image" | "video";
  category: string;
  file_url: string;
  caption: string | null;
  created_at: string;
}

interface ClinicalMediaPanelProps {
  patientId: string;
  appointmentId?: string;
  readOnly?: boolean;
  compact?: boolean;
}

const MEDIA_CATEGORIES = [
  { value: "clinical_photo", label: "Patient Exam Photo" },
  { value: "scan_xray", label: "Scan / X-Ray / Ultrasound" },
  { value: "external_lab", label: "External Lab / Referral Slip" },
  { value: "clinical_video", label: "Clinical Video" },
];

export function ClinicalMediaPanel({
  patientId,
  appointmentId,
  readOnly = false,
  compact = false,
}: ClinicalMediaPanelProps) {
  const { profile, user } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState("clinical_photo");
  const [caption, setCaption] = useState("");
  const [previewItem, setPreviewItem] = useState<ClinicalMediaItem | null>(null);

  const orgId = profile?.organization_id || null;

  const { data: mediaList, isLoading } = useQuery({
    queryKey: ["clinical-media", patientId, appointmentId || "all"],
    queryFn: async () => {
      let query = (supabase.from("clinical_media") as any)
        .select("*")
        .eq("patient_id", patientId)
        .order("created_at", { ascending: false });

      if (appointmentId) {
        query = query.eq("appointment_id", appointmentId);
      }

      const { data, error } = await query;
      if (error) {
        // Table might not exist yet if migration hasn't been applied
        console.warn("clinical_media fetch skipped:", error.message);
        return [] as ClinicalMediaItem[];
      }
      return (data || []) as ClinicalMediaItem[];
    },
    enabled: !!patientId && !!orgId,
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !orgId) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.error("Please connect to the internet to upload photos or videos.");
      return;
    }

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    if (!isImage && !isVideo) {
      toast.error("Only image or video files are supported.");
      return;
    }

    const maxBytes = isVideo ? 25 * 1024 * 1024 : 8 * 1024 * 1024;
    if (file.size > maxBytes) {
      toast.error(isVideo ? "Video must be under 25MB." : "Image must be under 8MB.");
      return;
    }

    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || (isVideo ? "mp4" : "jpg")).toLowerCase();
      const filePath = `${orgId}/${patientId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("clinical-media")
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from("clinical-media")
        .getPublicUrl(filePath);

      const { error: insertError } = await (supabase.from("clinical_media") as any).insert({
        organization_id: orgId,
        patient_id: patientId,
        appointment_id: appointmentId || null,
        uploaded_by: user?.id || null,
        media_type: isVideo ? "video" : "image",
        category,
        file_url: publicUrl,
        caption: caption.trim() || null,
      });

      if (insertError) throw insertError;

      setCaption("");
      queryClient.invalidateQueries({ queryKey: ["clinical-media"] });
      toast.success(isVideo ? "Video attached" : "Photo attached");
    } catch (err: any) {
      toast.error("Upload failed: " + (err?.message || "Check storage/migration setup."));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await (supabase.from("clinical_media") as any).delete().eq("id", id);
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ["clinical-media"] });
      toast.success("Attachment removed");
    } catch (err: any) {
      toast.error("Failed to remove: " + err.message);
    }
  };

  return (
    <div className="space-y-3">
      {!readOnly && (
        <div className={`grid gap-2 ${compact ? "grid-cols-1" : "sm:grid-cols-[180px_1fr_auto]"} items-center`}>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MEDIA_CATEGORIES.map((c) => (
                <SelectItem key={c.value} value={c.value} className="text-xs">
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Optional note (e.g. Right eye discharge, Chest X-ray)..."
            className="h-9 text-xs"
          />

          <div className="flex gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5 mr-1.5" />
              )}
              Photo / Video
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              capture="environment"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>
        </div>
      )}

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading attachments...</p>
      ) : mediaList && mediaList.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {mediaList.map((item) => (
            <div
              key={item.id}
              className="group relative rounded-lg border overflow-hidden bg-muted/30 cursor-pointer"
              onClick={() => setPreviewItem(item)}
            >
              {item.media_type === "video" ? (
                <div className="h-24 flex flex-col items-center justify-center bg-black/80 text-white">
                  <Film className="h-6 w-6 mb-1" />
                  <span className="text-[10px]">Play Video</span>
                </div>
              ) : (
                <img
                  src={item.file_url}
                  alt={item.caption || "Clinical attachment"}
                  className="h-24 w-full object-cover"
                />
              )}
              <div className="p-1.5 bg-card/95 border-t">
                <Badge variant="outline" className="text-[9px] px-1 py-0">
                  {MEDIA_CATEGORIES.find((c) => c.value === item.category)?.label || item.category}
                </Badge>
                {item.caption && (
                  <p className="text-[10px] text-foreground truncate mt-0.5">{item.caption}</p>
                )}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(item.id);
                  }}
                  className="absolute top-1 right-1 p-1 rounded-full bg-destructive text-destructive-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Remove"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
          <ImageIcon className="h-4 w-4 opacity-50" />
          <span>No supporting photos, scans, or videos attached yet.</span>
        </div>
      )}

      {/* Lightbox Preview Modal */}
      <Dialog open={!!previewItem} onOpenChange={(open) => !open && setPreviewItem(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {previewItem?.media_type === "video" ? (
                <Video className="h-4 w-4 text-primary" />
              ) : (
                <Camera className="h-4 w-4 text-primary" />
              )}
              {previewItem?.caption || "Clinical Attachment"}
            </DialogTitle>
          </DialogHeader>
          {previewItem && (
            <div className="space-y-2">
              {previewItem.media_type === "video" ? (
                <video
                  src={previewItem.file_url}
                  controls
                  autoPlay
                  className="w-full max-h-[65vh] rounded-lg bg-black"
                />
              ) : (
                <img
                  src={previewItem.file_url}
                  alt={previewItem.caption || "Clinical preview"}
                  className="w-full max-h-[65vh] object-contain rounded-lg bg-muted"
                />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
