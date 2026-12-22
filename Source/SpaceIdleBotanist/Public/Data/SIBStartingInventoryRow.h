// Copyright (c) 2026 Space Idle Botanist Project. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "Engine/DataTable.h"
#include "SIBStartingInventoryRow.generated.h"

/** One row per resource a new save starts with in DT_StartingInventory. Row names match DT_Resources. */
USTRUCT(BlueprintType)
struct SPACEIDLEBOTANIST_API FStartingInventoryRow : public FTableRowBase
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "SIB|Resource", meta = (ClampMin = "0"))
	int64 Amount = 0;
};
