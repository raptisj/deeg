"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { albumDetails, type AlbumDetails } from "@/lib/scans";

export function AlbumDetailsForm({ initial, save, cancel, label }: {
  initial?: Partial<AlbumDetails>;
  save: (details: AlbumDetails) => void;
  cancel?: () => void;
  label: string;
}) {
  const [invalid, setInvalid] = useState(false);
  return (
    <form className="space-y-3 text-left" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const details = albumDetails.safeParse({
        artist: form.get("artist"), title: form.get("title"),
        year: form.get("year") ? Number(form.get("year")) : null,
      });
      setInvalid(!details.success);
      if (details.success) save(details.data);
    }}>
      <label className="block text-sm font-medium">Album title
        <Input className="mt-1 bg-card" required name="title" defaultValue={initial?.title} maxLength={200} />
      </label>
      <label className="block text-sm font-medium">Artist
        <Input className="mt-1 bg-card" required name="artist" defaultValue={initial?.artist} maxLength={200} />
      </label>
      <label className="block text-sm font-medium">Year (optional)
        <Input className="mt-1 bg-card" name="year" inputMode="numeric" pattern="[1-9][0-9]{3}" maxLength={4}
          defaultValue={initial?.year ?? ""} />
      </label>
      {invalid && <p role="alert">Check the artist, album title and year.</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit">{label}</Button>
        {cancel && <Button variant="link" type="button" onClick={cancel}>Cancel</Button>}
      </div>
    </form>
  );
}
