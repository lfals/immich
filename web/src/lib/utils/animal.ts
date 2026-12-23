import type { MessageFormatter } from 'svelte-i18n';

export const getAnimalLabel = ($t: MessageFormatter, animal: { name: string; species: string }) => {
  if (animal.name) {
    return animal.name;
  }

  switch (animal.species) {
    case 'bird': {
      return $t('animal_species_bird');
    }
    case 'cat': {
      return $t('animal_species_cat');
    }
    case 'dog': {
      return $t('animal_species_dog');
    }
    case 'horse': {
      return $t('animal_species_horse');
    }
    case 'sheep': {
      return $t('animal_species_sheep');
    }
    case 'cow': {
      return $t('animal_species_cow');
    }
    case 'elephant': {
      return $t('animal_species_elephant');
    }
    case 'bear': {
      return $t('animal_species_bear');
    }
    case 'zebra': {
      return $t('animal_species_zebra');
    }
    case 'giraffe': {
      return $t('animal_species_giraffe');
    }
    default: {
      return $t('animal');
    }
  }
};
