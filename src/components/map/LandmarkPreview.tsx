"use client";

import { snapshotFromLandmark } from "@/lib/auth/saves";
import { SaveHeartButton } from "@/components/saves/SaveHeartButton";
import { NaverDirectionsButton } from "./NaverDirectionsButton";

export interface LandmarkPreviewTarget {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind?: string;
}

interface LandmarkPreviewProps {
  landmark: LandmarkPreviewTarget;
  onClose: () => void;
}

/**
 * Lightweight nationwide landmark panel — directions + Phase 7.2 save.
 */
export function LandmarkPreview({ landmark, onClose }: LandmarkPreviewProps) {
  const saveSnapshot = snapshotFromLandmark(landmark);

  return (
    <aside
      className="landmark-preview"
      role="dialog"
      aria-label={`${landmark.name} 랜드마크`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="landmark-preview__close"
        onClick={onClose}
        aria-label="랜드마크 정보 닫기"
      >
        ×
      </button>
      <div className="landmark-preview__body">
        <div className="landmark-preview__title-row">
          <p className="landmark-preview__category">전국 랜드마크</p>
          <SaveHeartButton snapshot={saveSnapshot} />
        </div>
        <h2 className="landmark-preview__name">{landmark.name}</h2>
        <div className="landmark-preview__actions">
          <NaverDirectionsButton
            lat={landmark.lat}
            lng={landmark.lng}
            placeName={landmark.name}
          />
        </div>
      </div>
    </aside>
  );
}
